import { db, nuevoId } from './db.ts'
import { crearTema } from './temario.ts'
import type { Fuente, PaginaFuente, Parte } from './tipos.ts'
import type { BorradorParte } from '../fuentes/estructura.ts'
import type { ResultadoPdf } from '../fuentes/leerPdf.ts'
import { textoUtil } from '../ia/lectura.ts'

// Fuentes del curso (hito 4b). La lectura del PDF y la reducción de fotos se reciben como
// funciones, para que este archivo no dependa del navegador y se pueda probar.

export type LectorPdf = (archivo: Blob, alAvanzar?: (hechas: number, total: number) => void) => Promise<ResultadoPdf>
export type ReductorImagen = (archivo: Blob) => Promise<Blob>

// Fuentes que se están leyendo ahora en esta pantalla (las demás "procesando" se interrumpieron).
const enProceso = new Set<string>()
export const seEstaLeyendo = (id: string) => enProceso.has(id)

function aPartes(borradores: BorradorParte[], fuente: Fuente): Parte[] {
  const partes: Parte[] = []
  const base = { fuenteId: fuente.id, cursoId: fuente.cursoId, temaIds: [] as string[] }
  for (const b of borradores) {
    const capitulo: Parte = { ...base, id: nuevoId(), padreId: null, titulo: b.titulo, desde: b.desde, hasta: b.hasta, orden: partes.length, sugerirTema: b.sugerirTema }
    partes.push(capitulo)
    for (const s of b.secciones) {
      partes.push({ ...base, id: nuevoId(), padreId: capitulo.id, titulo: s.titulo, desde: s.desde, hasta: s.hasta, orden: partes.length, sugerirTema: false })
    }
  }
  return partes
}

async function leerYGuardar(fuente: Fuente, archivo: Blob, leer: LectorPdf, alAvanzar?: (h: number, t: number) => void) {
  enProceso.add(fuente.id)
  try {
    const r = await leer(archivo, alAvanzar)
    const partes = aPartes(r.partes, fuente)
    await db.transaction('rw', db.fuentes, db.paginas, db.partes, async () => {
      await db.paginas.where('fuenteId').equals(fuente.id).delete()
      await db.partes.where('fuenteId').equals(fuente.id).delete()
      await db.paginas.bulkAdd(r.paginas.map((p) => ({ id: `${fuente.id}:${p.numero}`, fuenteId: fuente.id, numero: p.numero, texto: p.texto })))
      await db.partes.bulkAdd(partes)
      await db.fuentes.update(fuente.id, { estado: r.sinTexto ? 'sin-texto' : 'lista', paginas: r.paginas.length, metodo: r.metodo, error: undefined })
    })
  } catch (e) {
    const motivo = e instanceof Error ? e.message : String(e)
    await db.fuentes.update(fuente.id, { estado: 'error', error: `No se pudo leer el PDF: ${motivo}` })
  } finally {
    enProceso.delete(fuente.id)
  }
}

// Guarda la fuente nueva en su carpeta. Si la carpeta se borró mientras tanto, queda suelta en el curso.
// Se llama dentro de una transacción que incluya db.carpetas y db.fuentes.
async function agregarFuente(fuente: Fuente, carpetaId?: string) {
  const carpeta = carpetaId ? await db.carpetas.get(carpetaId) : undefined
  await db.fuentes.add(carpeta?.cursoId === fuente.cursoId ? { ...fuente, carpetaId } : fuente)
}

// Guarda el PDF, lo lee en el dispositivo y lo divide en partes. Devuelve el id de la fuente.
export async function subirPdf(cursoId: string, archivo: Blob, nombre: string, leer: LectorPdf, alAvanzar?: (h: number, t: number) => void, ahora = new Date(), carpetaId?: string): Promise<string> {
  const fuente: Fuente = {
    id: nuevoId(),
    cursoId,
    tipo: 'pdf',
    nombre,
    mime: archivo.type || 'application/pdf',
    bytes: archivo.size,
    paginas: 0,
    estado: 'procesando',
    creado: ahora.toISOString(),
  }
  await db.transaction('rw', db.carpetas, db.fuentes, db.archivos, async () => {
    await agregarFuente(fuente, carpetaId)
    await db.archivos.add({ fuenteId: fuente.id, datos: archivo })
  })
  await leerYGuardar(fuente, archivo, leer, alAvanzar)
  return fuente.id
}

// Vuelve a leer un PDF (si falló o se interrumpió). Se pierden las asignaciones de sus partes.
export async function releerPdf(fuenteId: string, leer: LectorPdf, alAvanzar?: (h: number, t: number) => void): Promise<void> {
  const [fuente, archivo] = await Promise.all([db.fuentes.get(fuenteId), db.archivos.get(fuenteId)])
  if (!fuente || fuente.tipo !== 'pdf') throw new Error('La fuente no existe.')
  if (!archivo) throw new Error('Falta el archivo de este PDF. Bórralo y vuelve a subirlo.')
  await db.fuentes.update(fuenteId, { estado: 'procesando', error: undefined })
  await leerYGuardar(fuente, archivo.datos, leer, alAvanzar)
}

// Guarda una foto (reducida) como una fuente de una sola "página".
export async function subirImagen(cursoId: string, archivo: Blob, nombre: string, reducir: ReductorImagen, ahora = new Date(), carpetaId?: string): Promise<string> {
  const datos = await reducir(archivo)
  const fuente: Fuente = {
    id: nuevoId(),
    cursoId,
    tipo: 'imagen',
    nombre,
    mime: datos.type || archivo.type,
    bytes: datos.size,
    paginas: 1,
    estado: 'lista',
    creado: ahora.toISOString(),
  }
  const titulo = sinExtension(nombre) || 'Foto'
  await db.transaction('rw', [db.carpetas, db.fuentes, db.archivos, db.partes], async () => {
    await agregarFuente(fuente, carpetaId)
    await db.archivos.add({ fuenteId: fuente.id, datos })
    await db.partes.add({ id: nuevoId(), fuenteId: fuente.id, cursoId, padreId: null, titulo, desde: 1, hasta: 1, orden: 0, sugerirTema: false, temaIds: [] })
  })
  return fuente.id
}

const sinExtension = (nombre: string) => nombre.replace(/\.[a-z0-9]+$/i, '')

// Cambia solo el nombre con que se ve la fuente; el archivo, sus páginas y sus temas no cambian.
// En las fotos, su única parte lleva el mismo nombre: también se actualiza.
export async function renombrarFuente(fuenteId: string, nombre: string): Promise<void> {
  const limpio = nombre.trim()
  if (!limpio) throw new Error('Escribe el nombre de la fuente.')
  await db.transaction('rw', db.fuentes, db.partes, async () => {
    const fuente = await db.fuentes.get(fuenteId)
    if (!fuente) throw new Error('La fuente no existe.')
    await db.fuentes.update(fuenteId, { nombre: limpio })
    if (fuente.tipo === 'imagen') await db.partes.where('fuenteId').equals(fuenteId).modify({ titulo: sinExtension(limpio) || 'Foto' })
  })
}

// ---- Orden de la lista de fuentes (se recuerda en este dispositivo) ----

export type OrdenFuentes = 'recientes' | 'antiguas' | 'nombre'

export const ORDENES_FUENTES: { valor: OrdenFuentes; nombre: string }[] = [
  { valor: 'recientes', nombre: 'Más recientes primero' },
  { valor: 'antiguas', nombre: 'Más antiguas primero' },
  { valor: 'nombre', nombre: 'Nombre (A–Z)' },
]

export function ordenarFuentes(fuentes: Fuente[], orden: OrdenFuentes): Fuente[] {
  // "numeric": "Clase 2" va antes que "Clase 10".
  const porNombre = (a: Fuente, b: Fuente) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true, sensitivity: 'base' })
  const porFecha = (a: Fuente, b: Fuente) => a.creado.localeCompare(b.creado)
  return [...fuentes].sort((a, b) => {
    if (orden === 'nombre') return porNombre(a, b) || porFecha(a, b)
    return (orden === 'antiguas' ? porFecha(a, b) : porFecha(b, a)) || porNombre(a, b)
  })
}

export async function leerOrdenFuentes(): Promise<OrdenFuentes> {
  const valor = (await db.dispositivo.get('ordenFuentes'))?.valor
  return ORDENES_FUENTES.find((o) => o.valor === valor)?.valor ?? 'recientes'
}

export async function guardarOrdenFuentes(orden: OrdenFuentes): Promise<void> {
  await db.dispositivo.put({ clave: 'ordenFuentes', valor: orden })
}

export async function borrarFuente(fuenteId: string): Promise<void> {
  await db.transaction('rw', [db.fuentes, db.archivos, db.paginas, db.partes], async () => {
    await db.paginas.where('fuenteId').equals(fuenteId).delete()
    await db.partes.where('fuenteId').equals(fuenteId).delete()
    await db.archivos.delete(fuenteId)
    await db.fuentes.delete(fuenteId)
  })
}

export async function partesDeFuente(fuenteId: string): Promise<Parte[]> {
  return (await db.partes.where('fuenteId').equals(fuenteId).toArray()).sort((a, b) => a.orden - b.orden)
}

// Las partes asignadas a un tema (de cualquier fuente del curso).
export async function partesDeTema(temaId: string): Promise<Parte[]> {
  return (await db.partes.where('temaIds').equals(temaId).toArray()).sort((a, b) => a.fuenteId.localeCompare(b.fuenteId) || a.orden - b.orden)
}

export async function asignarTemas(parteId: string, temaIds: string[]): Promise<void> {
  await db.partes.update(parteId, { temaIds: [...new Set(temaIds)] })
}

// Crea un tema por cada parte elegida (con su mismo nombre, en orden) y le asigna esa parte.
export async function crearTemasDesdePartes(parteIds: string[]): Promise<string[]> {
  const partes = (await db.partes.bulkGet(parteIds)).filter((p): p is Parte => !!p).sort((a, b) => a.orden - b.orden)
  const creados: string[] = []
  for (const p of partes) {
    const temaId = await crearTema(p.cursoId, p.titulo)
    await db.partes.update(p.id, { temaIds: [...new Set([...p.temaIds, temaId])] })
    creados.push(temaId)
  }
  return creados
}

// Texto de una parte, página por página: lo sacado del PDF más lo que la IA leyó de las imágenes.
// Las páginas sin contenido (portadas, en blanco) quedan vacías y no se mandan a la IA.
export async function textoDeParte(parteId: string): Promise<{ numero: number; texto: string; lectura?: PaginaFuente['lectura'] }[]> {
  const parte = await db.partes.get(parteId)
  if (!parte) return []
  return textoDePaginas(parte.fuenteId, parte.desde, parte.hasta)
}

export async function textoDePaginas(fuenteId: string, desde: number, hasta: number) {
  const ids = Array.from({ length: hasta - desde + 1 }, (_, i) => `${fuenteId}:${desde + i}`)
  return (await db.paginas.bulkGet(ids)).filter((p): p is PaginaFuente => !!p).map((p) => ({ numero: p.numero, texto: textoUtil(p), lectura: p.lectura }))
}

export async function archivoDeFuente(fuenteId: string): Promise<Blob | undefined> {
  return (await db.archivos.get(fuenteId))?.datos
}
