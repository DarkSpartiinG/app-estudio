import { db, nuevoId } from './db.ts'
import { textoDePaginas } from './fuentes.ts'
import { consultarIA, type OpcionesConsulta, type ResultadoConsulta } from './ia.ts'
import { crearTarjeta } from './repaso.ts'
import type { Parte, Tarjeta } from './tipos.ts'
import { textoDelDocumento } from '../ia/indice.ts'
import { tieneMarcasIA } from '../ia/marcas.ts'
import { interpretarPreguntas, pedidoDePreguntas, PREGUNTAS_POR_TROZO, TEXTO_DE_PRUEBA, trozosDePaginas, type Contexto, type PreguntaGenerada, type Trozo } from '../ia/preguntas.ts'
import { ErrorIA, type IdProveedor } from '../ia/tipos.ts'

// Crear preguntas con IA desde las fuentes de un tema (hito 5).
// Una consulta = un trozo (una sección, o parte de una sección larga). Lo ya generado se guarda
// y no se vuelve a pedir, salvo que Miky lo pida.

export type Pieza = {
  parte: Parte
  fuenteNombre: string
  trozo: Trozo
  indice: number // número de trozo dentro de la parte
  hecha: boolean // ya se generaron preguntas de este trozo para este tema
}

// Qué piezas tiene un tema: las partes asignadas; si un capítulo tiene secciones, se usan sus
// secciones (una consulta por sección). Las fotos todavía no (necesitan una IA que lea fotos).
export async function piezasDelTema(temaId: string): Promise<Pieza[]> {
  const asignadas = await db.partes.where('temaIds').equals(temaId).toArray()
  const ids = new Set(asignadas.map((p) => p.id))
  const usar: Parte[] = []
  for (const p of asignadas.sort((a, b) => a.fuenteId.localeCompare(b.fuenteId) || a.orden - b.orden)) {
    if (p.padreId && ids.has(p.padreId)) continue // ya entra con su capítulo
    const secciones = p.padreId ? [] : await db.partes.where('fuenteId').equals(p.fuenteId).filter((s) => s.padreId === p.id).toArray()
    if (secciones.length === 0) usar.push(p)
    else {
      // Si el capítulo empieza antes de su primera sección, esas páginas van como una pieza más.
      const primera = Math.min(...secciones.map((s) => s.desde))
      if (primera > p.desde) usar.push({ ...p, titulo: `${p.titulo} (inicio)`, hasta: primera - 1 })
      usar.push(...secciones.sort((a, b) => a.orden - b.orden))
    }
  }
  const generadas = await db.generaciones.where('temaId').equals(temaId).toArray()
  const hechas = new Set(generadas.map((g) => `${g.parteId}:${g.desde}-${g.hasta}`))
  const fuentes = new Map((await db.fuentes.bulkGet([...new Set(usar.map((p) => p.fuenteId))])).filter((f) => !!f).map((f) => [f!.id, f!]))

  const piezas: Pieza[] = []
  for (const parte of usar) {
    const fuente = fuentes.get(parte.fuenteId)
    // "sin-texto" (escaneado): sirve si la IA ya leyó sus páginas como imágenes.
    if (!fuente || fuente.tipo !== 'pdf' || (fuente.estado !== 'lista' && fuente.estado !== 'sin-texto')) continue
    const paginas = await textoDePaginas(parte.fuenteId, parte.desde, parte.hasta)
    trozosDePaginas(paginas).forEach((trozo, indice) =>
      piezas.push({ parte, fuenteNombre: fuente.nombre, trozo, indice, hecha: hechas.has(`${parte.id}:${trozo.desde}-${trozo.hasta}`) }),
    )
  }
  return piezas
}

export type ResultadoGeneracion = { creadas: number; consulta: ResultadoConsulta }

// Hasta este largo (unos 17 mil tokens) se manda el documento entero como contexto, para que la IA
// relacione ideas de páginas distintas. Si es más largo, va su resumen (o la lista de sus partes).
export const LETRAS_MAXIMAS_DOCUMENTO = 60_000

export async function contextoDeFuente(fuenteId: string): Promise<Contexto | undefined> {
  const fuente = await db.fuentes.get(fuenteId)
  if (!fuente || fuente.paginas === 0) return undefined
  const paginas = (await textoDePaginas(fuenteId, 1, fuente.paginas)).filter((p) => p.lectura !== 'vacia' && p.texto.trim())
  const documento = textoDelDocumento(paginas)
  if (documento.length <= LETRAS_MAXIMAS_DOCUMENTO) return { tipo: 'documento', texto: documento, total: fuente.paginas }
  const capitulos = (await db.partes.where('fuenteId').equals(fuenteId).toArray()).filter((p) => p.padreId === null).sort((a, b) => a.orden - b.orden)
  const lista = capitulos.map((p) => `- ${p.titulo} (pp. ${p.desde}–${p.hasta})${p.resumen ? `: ${p.resumen}` : ''}`).join('\n')
  return { tipo: 'resumen', texto: [fuente.resumen, `Partes del documento:\n${lista}`].filter(Boolean).join('\n\n').slice(0, 20_000) }
}

// Lo que añadió la IA, para guardarlo en la pregunta (solo si hay algo).
function agregado(p: PreguntaGenerada, sinFuentes = false): Tarjeta['agregadoIA'] {
  const marcada = tieneMarcasIA(p.pregunta) || tieneMarcasIA(p.respuesta)
  if (!sinFuentes && !marcada && p.agregadoIA.length === 0 && p.datosFuera.length === 0) return undefined
  return { notas: p.agregadoIA, datos: p.datosFuera, ...(sinFuentes ? { sinFuentes: true } : {}) }
}

// Genera preguntas de una pieza. Quedan "por revisar": no entran al repaso hasta aprobarlas.
export async function generarPreguntas(
  temaId: string,
  pieza: Pieza,
  opciones: Pick<OpcionesConsulta, 'confirmarPago' | 'ahora' | 'crear'> & { repetir?: boolean },
): Promise<ResultadoGeneracion> {
  if (pieza.hecha && !opciones.repetir) throw new ErrorIA('respuesta', 'Ya creaste preguntas de esta parte. Si quieres más, usa "Crear otra vez".')
  const tema = await db.temas.get(temaId)
  if (!tema) throw new Error('El tema no existe.')
  const curso = await db.cursos.get(tema.cursoId)
  const ahora = opciones.ahora ?? new Date()
  const contexto = await contextoDeFuente(pieza.parte.fuenteId)
  // Texto que vio la IA: contra esto se revisan los números de cada pregunta.
  const visto = contexto?.tipo === 'documento' ? contexto.texto : `${pieza.trozo.texto}\n${contexto?.texto ?? ''}`
  const total = (await db.fuentes.get(pieza.parte.fuenteId))?.paginas ?? pieza.trozo.hasta
  const consulta = await consultarIA({
    tarea: 'preguntas',
    peticion: pedidoDePreguntas({
      curso: curso?.nombre ?? '',
      tema: tema.nombre,
      enfoque: tema.enfoque,
      fuente: `${pieza.fuenteNombre}, ${pieza.parte.titulo}`,
      trozo: pieza.trozo,
      contexto,
    }),
    confirmarPago: opciones.confirmarPago,
    ahora,
    crear: opciones.crear,
  })
  const preguntas = interpretarPreguntas(consulta.texto, pieza.trozo, PREGUNTAS_POR_TROZO, { fuentes: visto, total })
  for (const [i, p] of preguntas.entries()) {
    // Un milisegundo de diferencia entre cada una, para que se revisen en el orden en que llegaron.
    const id = await crearTarjeta({ cursoId: tema.cursoId, temaId, tipo: p.tipo, pregunta: p.pregunta, respuesta: p.respuesta, origen: 'ia' }, new Date(ahora.getTime() + i))
    await db.tarjetas.update(id, {
      revision: 'pendiente',
      origenFuente: {
        fuenteId: pieza.parte.fuenteId,
        parteId: pieza.parte.id,
        desde: p.paginas[0] ?? pieza.trozo.desde,
        hasta: p.paginas.at(-1) ?? pieza.trozo.hasta,
        ...(p.paginas.length ? { paginas: p.paginas } : {}),
      },
      agregadoIA: agregado(p),
    })
  }
  await db.generaciones.add({
    id: nuevoId(),
    temaId,
    parteId: pieza.parte.id,
    trozo: pieza.indice,
    desde: pieza.trozo.desde,
    hasta: pieza.trozo.hasta,
    fecha: ahora.toISOString(),
    preguntas: preguntas.length,
    proveedor: consulta.proveedor,
  })
  return { creadas: preguntas.length, consulta }
}

// ---- Temas sugeridos por la IA (sin páginas en las fuentes) ----
// Decisión de Miky: sus preguntas se piden solo con un botón aparte y con aviso; todas quedan marcadas.

const parteSinFuentes = (temaId: string) => `sugerido:${temaId}`

export async function yaGeneradoSinFuentes(temaId: string): Promise<boolean> {
  return (await db.generaciones.where('parteId').equals(parteSinFuentes(temaId)).count()) > 0
}

export async function generarPreguntasSinFuentes(temaId: string, opciones: Pick<OpcionesConsulta, 'confirmarPago' | 'ahora' | 'crear'>): Promise<ResultadoGeneracion> {
  const tema = await db.temas.get(temaId)
  if (!tema?.sugeridoPorIA) throw new Error('Este tema no es una sugerencia de la IA.')
  const curso = await db.cursos.get(tema.cursoId)
  const ahora = opciones.ahora ?? new Date()
  const otros = (await db.temas.where('cursoId').equals(tema.cursoId).toArray()).filter((t) => t.id !== temaId && !t.sugeridoPorIA).sort((a, b) => a.orden - b.orden)
  const vacio: Trozo = { desde: 0, hasta: 0, texto: '' }
  const consulta = await consultarIA({
    tarea: 'preguntas',
    peticion: pedidoDePreguntas({
      curso: curso?.nombre ?? '',
      tema: tema.nombre,
      enfoque: tema.enfoque,
      fuente: 'ninguna',
      trozo: vacio,
      sinFuentes: tema.sugeridoPorIA,
      contexto: otros.length ? { tipo: 'resumen', texto: `Temas del curso: ${otros.map((t) => t.nombre).join('; ')}` } : undefined,
    }),
    confirmarPago: opciones.confirmarPago,
    ahora,
    crear: opciones.crear,
  })
  const preguntas = interpretarPreguntas(consulta.texto, vacio, PREGUNTAS_POR_TROZO, { fuentes: '', total: 0 })
  for (const [i, p] of preguntas.entries()) {
    const id = await crearTarjeta({ cursoId: tema.cursoId, temaId, tipo: p.tipo, pregunta: p.pregunta, respuesta: p.respuesta, origen: 'ia' }, new Date(ahora.getTime() + i))
    await db.tarjetas.update(id, { revision: 'pendiente', agregadoIA: agregado(p, true) })
  }
  await db.generaciones.add({ id: nuevoId(), temaId, parteId: parteSinFuentes(temaId), trozo: 0, desde: 0, hasta: 0, fecha: ahora.toISOString(), preguntas: preguntas.length, proveedor: consulta.proveedor })
  return { creadas: preguntas.length, consulta }
}

// Prueba de calidad de un proveedor: 3 preguntas de un texto corto. Miky decide si sirve.
export async function probarProveedor(id: IdProveedor, opciones: Pick<OpcionesConsulta, 'confirmarPago' | 'ahora' | 'crear'>): Promise<{ preguntas: PreguntaGenerada[]; consulta: ResultadoConsulta }> {
  const consulta = await consultarIA({
    tarea: 'prueba',
    soloProveedor: id,
    peticion: pedidoDePreguntas({ curso: 'Química General', tema: 'Densidad', enfoque: 'entender', fuente: 'Texto de prueba de la app', trozo: TEXTO_DE_PRUEBA, cantidad: 3 }),
    ...opciones,
  })
  return { preguntas: interpretarPreguntas(consulta.texto, TEXTO_DE_PRUEBA, 3), consulta }
}

// ---- Revisión de las preguntas de la IA ----

export async function pendientesDelTema(temaId: string) {
  return (await db.tarjetas.where('temaId').equals(temaId).filter((t) => t.revision === 'pendiente').toArray()).sort((a, b) => a.creado.localeCompare(b.creado) || a.id.localeCompare(b.id))
}

export async function aprobarPregunta(id: string): Promise<void> {
  await db.tarjetas.where('id').equals(id).modify((t) => {
    delete t.revision
  })
}

export async function aprobarTodas(temaId: string): Promise<number> {
  return db.tarjetas.where('temaId').equals(temaId).filter((t) => t.revision === 'pendiente').modify((t) => {
    delete t.revision
  })
}
