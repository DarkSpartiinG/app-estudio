import { db, nuevoId } from './db.ts'
import { crearTarjeta } from './repaso.ts'
import type { Enfoque, Generacion, Intento, Tarjeta, Tema, TipoActividad } from './tipos.ts'

// Temario manual (hito 4a): crear, renombrar, ordenar, unir, dividir y borrar temas,
// y escribir preguntas a mano. Las preguntas guardan su memoria aunque cambien de tema.

function limpiarNombre(nombre: string): string {
  const limpio = nombre.trim()
  if (!limpio) throw new Error('Escribe el nombre del tema.')
  return limpio
}

export async function temasDelCurso(cursoId: string): Promise<Tema[]> {
  return (await db.temas.where('cursoId').equals(cursoId).toArray()).sort((a, b) => a.orden - b.orden)
}

// Deja el orden como 0, 1, 2... sin huecos.
async function renumerar(cursoId: string): Promise<void> {
  const temas = await temasDelCurso(cursoId)
  await Promise.all(temas.map((t, i) => (t.orden === i ? undefined : db.temas.update(t.id, { orden: i }))))
}

export async function crearTema(cursoId: string, nombre: string, ahora = new Date()): Promise<string> {
  const id = nuevoId()
  await db.transaction('rw', db.temas, async () => {
    const orden = (await db.temas.where('cursoId').equals(cursoId).count())
    await db.temas.add({ id, cursoId, nombre: limpiarNombre(nombre), orden, enfoque: 'entender', creado: ahora.toISOString() })
  })
  return id
}

export async function renombrarTema(id: string, nombre: string): Promise<void> {
  await db.temas.update(id, { nombre: limpiarNombre(nombre) })
}

export async function cambiarEnfoque(id: string, enfoque: Enfoque): Promise<void> {
  await db.temas.update(id, { enfoque })
}

// Pone un tema en otra posición (0 = primero). Los demás conservan su orden.
export async function moverTemaA(id: string, posicion: number): Promise<void> {
  await db.transaction('rw', db.temas, async () => {
    const tema = await db.temas.get(id)
    if (!tema) return
    const otros = (await temasDelCurso(tema.cursoId)).filter((t) => t.id !== id)
    otros.splice(Math.max(0, Math.min(posicion, otros.length)), 0, tema)
    await Promise.all(otros.map((t, i) => (t.orden === i ? undefined : db.temas.update(t.id, { orden: i }))))
  })
}

// Une "origen" dentro de "destino": las preguntas (con su memoria e historial) pasan a destino.
export async function unirTemas(origenId: string, destinoId: string): Promise<void> {
  if (origenId === destinoId) throw new Error('Elige otro tema para unir.')
  await db.transaction('rw', [db.temas, db.tarjetas, db.intentos, db.partes, db.generaciones], async () => {
    const [origen, destino] = await Promise.all([db.temas.get(origenId), db.temas.get(destinoId)])
    if (!origen || !destino) throw new Error('Uno de los temas no existe.')
    if (origen.cursoId !== destino.cursoId) throw new Error('Solo se pueden unir temas del mismo curso.')
    await db.tarjetas.where('temaId').equals(origenId).modify({ temaId: destinoId })
    // Las partes de fuentes del tema unido pasan al destino.
    await db.partes.where('temaIds').equals(origenId).modify((p) => {
      p.temaIds = [...new Set(p.temaIds.map((t) => (t === origenId ? destinoId : t)))]
    })
    await db.intentos.where('cursoId').equals(origen.cursoId).filter((i) => i.temaId === origenId).modify({ temaId: destinoId })
    await db.generaciones.where('temaId').equals(origenId).modify({ temaId: destinoId })
    await db.temas.delete(origenId)
    await renumerar(origen.cursoId)
  })
}

// Divide un tema: las preguntas elegidas pasan a un tema nuevo, justo debajo del original.
export async function dividirTema(id: string, tarjetaIds: string[], nombreNuevo: string, ahora = new Date()): Promise<string> {
  const nombre = limpiarNombre(nombreNuevo)
  if (tarjetaIds.length === 0) throw new Error('Elige al menos una pregunta para el tema nuevo.')
  const nuevo = nuevoId()
  await db.transaction('rw', db.temas, db.tarjetas, db.intentos, async () => {
    const tema = await db.temas.get(id)
    if (!tema) throw new Error('El tema no existe.')
    const elegidas = new Set(tarjetaIds)
    const delTema = await db.tarjetas.where('temaId').equals(id).toArray()
    if (delTema.filter((t) => elegidas.has(t.id)).length !== elegidas.size) throw new Error('Alguna pregunta elegida no es de este tema.')
    // Hace lugar debajo del tema original.
    await db.temas.where('cursoId').equals(tema.cursoId).filter((t) => t.orden > tema.orden).modify((t) => { t.orden += 1 })
    await db.temas.add({ id: nuevo, cursoId: tema.cursoId, nombre, orden: tema.orden + 1, enfoque: tema.enfoque, creado: ahora.toISOString() })
    await db.tarjetas.where('id').anyOf([...elegidas]).modify({ temaId: nuevo })
    await db.intentos.where('tarjetaId').anyOf([...elegidas]).modify({ temaId: nuevo })
  })
  return nuevo
}

// Lo que se perdería al borrar un tema, para mostrarlo antes de confirmar.
export type Perdidas = { aprobadas: number; porRevisar: number; repasos: number }

export async function perdidasDelTema(id: string): Promise<Perdidas> {
  const tarjetas = await db.tarjetas.where('temaId').equals(id).toArray()
  const porRevisar = tarjetas.filter((t) => t.revision === 'pendiente').length
  const repasos = await db.intentos.where('tarjetaId').anyOf(tarjetas.map((t) => t.id)).count()
  return { aprobadas: tarjetas.length - porRevisar, porRevisar, repasos }
}

// Copia de todo lo borrado con un tema, para poder deshacerlo. "partes" dice en qué lugar de cada parte
// estaba el tema (el primero es el principal).
export type TemaBorrado = { tema: Tema; tarjetas: Tarjeta[]; intentos: Intento[]; generaciones: Generacion[]; partes: { id: string; lugar: number }[] }

// Borra el tema con sus preguntas y su historial. Las fuentes no se borran: solo dejan de
// estar asignadas a este tema. Devuelve la copia de lo borrado.
export async function borrarTema(id: string): Promise<TemaBorrado | undefined> {
  return db.transaction('rw', [db.temas, db.tarjetas, db.intentos, db.partes, db.generaciones], async () => {
    const tema = await db.temas.get(id)
    if (!tema) return undefined
    const partes = (await db.partes.where('temaIds').equals(id).toArray()).map((p) => ({ id: p.id, lugar: p.temaIds.indexOf(id) }))
    const generaciones = await db.generaciones.where('temaId').equals(id).toArray()
    const tarjetas = await db.tarjetas.where('temaId').equals(id).toArray()
    const intentos = await db.intentos.where('tarjetaId').anyOf(tarjetas.map((t) => t.id)).toArray()
    await db.partes.where('temaIds').equals(id).modify((p) => {
      p.temaIds = p.temaIds.filter((t) => t !== id)
    })
    await db.generaciones.bulkDelete(generaciones.map((g) => g.id))
    await db.intentos.bulkDelete(intentos.map((i) => i.id))
    await db.tarjetas.bulkDelete(tarjetas.map((t) => t.id))
    await db.temas.delete(id)
    await renumerar(tema.cursoId)
    return { tema, tarjetas, intentos, generaciones, partes }
  })
}

// Deshace el borrado: vuelve el tema a su lugar, con sus preguntas, su historial y sus páginas.
export async function restaurarTema(copia: TemaBorrado): Promise<void> {
  const { tema } = copia
  await db.transaction('rw', [db.cursos, db.temas, db.tarjetas, db.intentos, db.partes, db.generaciones], async () => {
    if (await db.temas.get(tema.id)) return // ya se restauró
    if (!(await db.cursos.get(tema.cursoId))) throw new Error('El curso de este tema ya no existe.')
    await db.temas.where('cursoId').equals(tema.cursoId).filter((t) => t.orden >= tema.orden).modify((t) => { t.orden += 1 })
    await db.temas.add(tema)
    await renumerar(tema.cursoId)
    await db.tarjetas.bulkAdd(copia.tarjetas)
    await db.intentos.bulkAdd(copia.intentos)
    await db.generaciones.bulkAdd(copia.generaciones)
    for (const { id, lugar } of copia.partes) {
      await db.partes.where('id').equals(id).modify((p) => {
        p.temaIds.splice(lugar, 0, tema.id)
      })
    }
  })
}

// ---- Borrar varios temas vacíos a la vez ----

// Nombres de una página suelta ("Diapositiva 12"): los dejaba "Crear temas desde los capítulos" en los
// PDF que traen una entrada de índice por diapositiva.
export const pareceDePaginaSuelta = (nombre: string) => /^\s*(diapositiva|l[aá]mina|slide|p[aá]gina|page)\s*\d+\s*$/i.test(nombre)

// sugerido: viene marcado para borrar. Los demás también están vacíos, pero pueden ser buenos (por
// ejemplo, los recién creados con el índice por IA): Miky decide.
export type TemaVacio = { tema: Tema; sugerido: boolean; conPaginas: boolean }

// Temas sin ninguna pregunta. Si tiene preguntas "por revisar", no está vacío.
export async function temasVacios(cursoId: string): Promise<TemaVacio[]> {
  const [temas, tarjetas, partes] = await Promise.all([
    temasDelCurso(cursoId),
    db.tarjetas.where('cursoId').equals(cursoId).toArray(),
    db.partes.where('cursoId').equals(cursoId).toArray(),
  ])
  const conPreguntas = new Set(tarjetas.map((t) => t.temaId))
  const conPaginas = new Set(partes.flatMap((p) => p.temaIds))
  return temas
    .filter((t) => !conPreguntas.has(t.id))
    .map((tema) => ({ tema, sugerido: pareceDePaginaSuelta(tema.nombre), conPaginas: conPaginas.has(tema.id) }))
}

// Borra los temas elegidos. Vuelve a mirar cada uno al borrar: si ya tiene preguntas, no se toca.
export async function borrarTemasVacios(cursoId: string, ids: string[]): Promise<number> {
  return db.transaction('rw', [db.temas, db.tarjetas, db.partes, db.generaciones], async () => {
    const conPreguntas = new Set((await db.tarjetas.where('temaId').anyOf(ids).toArray()).map((t) => t.temaId))
    const delCurso = new Set(await db.temas.where('cursoId').equals(cursoId).primaryKeys())
    const borrar = new Set(ids.filter((id) => delCurso.has(id) && !conPreguntas.has(id)))
    const lista = [...borrar]
    await db.partes.where('cursoId').equals(cursoId).filter((p) => p.temaIds.some((t) => borrar.has(t))).modify((p) => {
      p.temaIds = p.temaIds.filter((t) => !borrar.has(t))
    })
    await db.generaciones.where('temaId').anyOf(lista).delete()
    await db.temas.bulkDelete(lista)
    await renumerar(cursoId)
    return lista.length
  })
}

// ---- Preguntas escritas a mano ----

export type DatosPregunta = { tipo: TipoActividad; pregunta: string; respuesta: string }

function limpiarPregunta(d: DatosPregunta): DatosPregunta {
  const pregunta = d.pregunta.trim()
  const respuesta = d.respuesta.trim()
  if (!pregunta) throw new Error('Escribe la pregunta.')
  if (!respuesta) throw new Error('Escribe la respuesta, para poder compararla cuando repases.')
  return { tipo: d.tipo, pregunta, respuesta }
}

export async function crearPregunta(temaId: string, datos: DatosPregunta, ahora = new Date()): Promise<string> {
  const tema = await db.temas.get(temaId)
  if (!tema) throw new Error('El tema no existe.')
  return crearTarjeta({ cursoId: tema.cursoId, temaId, origen: 'manual', ...limpiarPregunta(datos) }, ahora)
}

// Cambiar el texto no borra lo que ya recuerdas de esa pregunta.
export async function editarPregunta(id: string, datos: DatosPregunta): Promise<void> {
  await db.tarjetas.update(id, limpiarPregunta(datos) as Partial<Tarjeta>)
}

export async function borrarPregunta(id: string): Promise<void> {
  await db.transaction('rw', db.tarjetas, db.intentos, async () => {
    await db.intentos.where('tarjetaId').equals(id).delete()
    await db.tarjetas.delete(id)
  })
}
