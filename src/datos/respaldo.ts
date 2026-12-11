import { db, TABLAS_DE_FUENTES, TABLAS_LOCALES } from './db.ts'
import { hoyISO } from './fechas.ts'

// Versión del formato del archivo de respaldo. Sube si cambia su forma.
export const FORMATO_RESPALDO = 1

export type Respaldo = {
  app: 'app-estudio'
  formato: number
  creado: string
  // Sin fuentes: van los datos de las fuentes y sus partes, pero no los archivos ni el texto.
  // Con fuentes: también los archivos (en base64) y el texto de cada página.
  incluyeFuentes: boolean
  tablas: Record<string, unknown[]>
}

export type ResumenRespaldo = {
  creado: string
  cursos: number
  enMantenimiento: number
  fuentes: number
  incluyeFuentes: boolean
}

export class ErrorRespaldo extends Error {}

function tablasExportables() {
  return db.tables.filter((t) => !TABLAS_LOCALES.has(t.name))
}

// Respaldo sin fuentes (liviano): es el que se prepara de antemano para Compartir.
export async function crearRespaldo(): Promise<Respaldo> {
  const tablas: Record<string, unknown[]> = {}
  const elegidas = tablasExportables().filter((t) => !TABLAS_DE_FUENTES.has(t.name))
  await db.transaction('r', elegidas, async () => {
    for (const t of elegidas) tablas[t.name] = await t.toArray()
  })
  return { app: 'app-estudio', formato: FORMATO_RESPALDO, creado: new Date().toISOString(), incluyeFuentes: false, tablas }
}

// Pasa un archivo a base64 por trozos, para no armar un texto gigante de una vez.
async function* base64PorTrozos(datos: Blob): AsyncGenerator<string> {
  const TROZO = 3 * 1024 * 1024 // múltiplo de 3: así cada trozo en base64 se puede pegar al siguiente
  for (let inicio = 0; inicio < datos.size; inicio += TROZO) {
    const bytes = new Uint8Array(await datos.slice(inicio, inicio + TROZO).arrayBuffer())
    let binario = ''
    for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    yield btoa(binario)
  }
}

// El archivo de respaldo listo para descargar. Con fuentes puede pesar cientos de MB:
// se arma por partes (un Blob) en vez de un solo texto enorme.
export async function crearArchivoRespaldo(conFuentes: boolean): Promise<Blob> {
  const base = await crearRespaldo()
  if (!conFuentes) return new Blob([JSON.stringify(base)], { type: 'application/json' })

  const paginas = await db.paginas.toArray()
  // "archivos" va al final de "tablas", que va al final del respaldo: se busca la ÚLTIMA marca,
  // así no importa si algún texto tuyo contiene esa misma palabra.
  const json = JSON.stringify({ ...base, incluyeFuentes: true, tablas: { ...base.tablas, paginas, archivos: '__ARCHIVOS__' } })
  const marca = '"archivos":"__ARCHIVOS__"'
  const corte = json.lastIndexOf(marca)
  const antes = json.slice(0, corte) + '"archivos":'
  const despues = json.slice(corte + marca.length)
  const partes: BlobPart[] = [antes, '[']
  const archivos = await db.archivos.toArray()
  for (const [i, a] of archivos.entries()) {
    partes.push(`${i ? ',' : ''}{"fuenteId":${JSON.stringify(a.fuenteId)},"mime":${JSON.stringify(a.datos.type)},"base64":"`)
    for await (const trozo of base64PorTrozos(a.datos)) partes.push(trozo)
    partes.push('"}')
  }
  partes.push(']', despues)
  return new Blob(partes, { type: 'application/json' })
}

function desdeBase64(texto: string, mime: string): Blob {
  const binario = atob(texto)
  const bytes = new Uint8Array(binario.length)
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

// Con fecha, hora y minutos en hora local, para distinguir varios respaldos del mismo día.
// Ejemplo: respaldo-estudio-2026-11-27-0921.json (al compartir sale como .txt).
export function nombreArchivo(ahora = new Date()): string {
  const hora = String(ahora.getHours()).padStart(2, '0')
  const minutos = String(ahora.getMinutes()).padStart(2, '0')
  return `respaldo-estudio-${hoyISO(ahora)}-${hora}${minutos}.json`
}

function esObjeto(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x)
}

// Revisa que el texto sea un respaldo válido de esta app, sin tocar nada guardado.
export function leerRespaldo(texto: string): Respaldo {
  let datos: unknown
  try {
    datos = JSON.parse(texto)
  } catch {
    throw new ErrorRespaldo('El archivo no es un respaldo de esta app (no se pudo leer).')
  }
  if (!esObjeto(datos) || datos.app !== 'app-estudio' || !esObjeto(datos.tablas)) {
    throw new ErrorRespaldo('El archivo no es un respaldo de esta app.')
  }
  if (typeof datos.formato !== 'number' || datos.formato < 1) {
    throw new ErrorRespaldo('El respaldo está dañado: no indica su versión.')
  }
  if (datos.formato > FORMATO_RESPALDO) {
    throw new ErrorRespaldo('Este respaldo se hizo con una versión más nueva de la app. Actualiza la app y vuelve a intentarlo.')
  }
  const tablas = datos.tablas
  for (const [nombre, filas] of Object.entries(tablas)) {
    if (!Array.isArray(filas)) throw new ErrorRespaldo(`El respaldo está dañado (tabla "${nombre}").`)
  }
  const cursos = (tablas.cursos ?? []) as unknown[]
  for (const c of cursos) {
    if (
      !esObjeto(c) ||
      typeof c.id !== 'string' ||
      typeof c.nombre !== 'string' ||
      (c.estado !== 'activo' && c.estado !== 'mantenimiento') ||
      !Array.isArray(c.examenes) ||
      !Array.isArray(c.tipos)
    ) {
      throw new ErrorRespaldo('El respaldo está dañado: hay un curso incompleto.')
    }
  }
  for (const a of (tablas.archivos ?? []) as unknown[]) {
    if (!esObjeto(a) || typeof a.fuenteId !== 'string' || typeof a.mime !== 'string' || typeof a.base64 !== 'string') {
      throw new ErrorRespaldo('El respaldo está dañado: hay un archivo de fuente incompleto.')
    }
  }
  for (const c of (tablas.carpetas ?? []) as unknown[]) {
    if (!esObjeto(c) || typeof c.id !== 'string' || typeof c.cursoId !== 'string' || typeof c.nombre !== 'string') {
      throw new ErrorRespaldo('El respaldo está dañado: hay una carpeta incompleta.')
    }
  }
  for (const t of (tablas.temas ?? []) as unknown[]) {
    if (!esObjeto(t) || typeof t.id !== 'string' || typeof t.cursoId !== 'string' || typeof t.nombre !== 'string' || typeof t.orden !== 'number') {
      throw new ErrorRespaldo('El respaldo está dañado: hay un tema incompleto.')
    }
  }
  for (const t of (tablas.tarjetas ?? []) as unknown[]) {
    if (!esObjeto(t) || typeof t.id !== 'string' || typeof t.cursoId !== 'string' || !esObjeto(t.memoria) || typeof t.memoria.dueAt !== 'string') {
      throw new ErrorRespaldo('El respaldo está dañado: hay una pregunta incompleta.')
    }
  }
  return datos as Respaldo
}

export function resumirRespaldo(r: Respaldo): ResumenRespaldo {
  const cursos = (r.tablas.cursos ?? []) as { estado: string }[]
  return {
    creado: r.creado,
    cursos: cursos.length,
    enMantenimiento: cursos.filter((c) => c.estado === 'mantenimiento').length,
    fuentes: (r.tablas.fuentes ?? []).length,
    incluyeFuentes: r.incluyeFuentes === true,
  }
}

// Reemplaza TODO lo guardado por el contenido del respaldo. Si algo falla, no cambia nada.
export async function restaurarRespaldo(r: Respaldo): Promise<void> {
  const tablas = tablasExportables()
  const filasDe = (nombre: string): unknown[] => {
    const filas = r.tablas[nombre] ?? []
    if (nombre !== 'archivos') return filas
    return (filas as { fuenteId: string; mime: string; base64: string }[]).map((a) => ({ fuenteId: a.fuenteId, datos: desdeBase64(a.base64, a.mime) }))
  }
  await db.transaction('rw', tablas, async () => {
    for (const t of tablas) {
      await t.clear()
      const filas = filasDe(t.name)
      if (filas.length) await t.bulkAdd(filas)
    }
    // Sin fuentes, los PDF y fotos no vinieron: se marcan para volver a subirlos.
    if (!r.incluyeFuentes) await db.fuentes.toCollection().modify({ estado: 'sin-archivo' })
  })
  await marcarRespaldo()
}

export async function marcarRespaldo(fecha = new Date().toISOString()): Promise<void> {
  await db.dispositivo.put({ clave: 'ultimoRespaldo', valor: fecha })
}

export async function leerUltimoRespaldo(): Promise<string | undefined> {
  return (await db.dispositivo.get('ultimoRespaldo'))?.valor
}

// Aviso suave: hay cursos y pasaron 7 días o más sin respaldo (o nunca se hizo).
export const DIAS_AVISO_RESPALDO = 7

export function necesitaRespaldo(hayCursos: boolean, ultimo: string | undefined, ahora = new Date()): boolean {
  if (!hayCursos) return false
  if (!ultimo) return true
  return ahora.getTime() - new Date(ultimo).getTime() >= DIAS_AVISO_RESPALDO * 86_400_000
}
