import { db, TABLAS_LOCALES } from './db.ts'
import { hoyISO } from './fechas.ts'

// Versión del formato del archivo de respaldo. Sube si cambia su forma.
export const FORMATO_RESPALDO = 1

export type Respaldo = {
  app: 'app-estudio'
  formato: number
  creado: string
  incluyeFuentes: boolean // en el hito 4 se podrá elegir "con fuentes" o "sin fuentes"
  tablas: Record<string, unknown[]>
}

export type ResumenRespaldo = {
  creado: string
  cursos: number
  enMantenimiento: number
}

export class ErrorRespaldo extends Error {}

function tablasExportables() {
  return db.tables.filter((t) => !TABLAS_LOCALES.has(t.name))
}

export async function crearRespaldo(): Promise<Respaldo> {
  const tablas: Record<string, unknown[]> = {}
  await db.transaction('r', tablasExportables(), async () => {
    for (const t of tablasExportables()) tablas[t.name] = await t.toArray()
  })
  return { app: 'app-estudio', formato: FORMATO_RESPALDO, creado: new Date().toISOString(), incluyeFuentes: false, tablas }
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
  }
}

// Reemplaza TODO lo guardado por el contenido del respaldo. Si algo falla, no cambia nada.
export async function restaurarRespaldo(r: Respaldo): Promise<void> {
  const tablas = tablasExportables()
  await db.transaction('rw', tablas, async () => {
    for (const t of tablas) {
      await t.clear()
      const filas = r.tablas[t.name]
      if (filas?.length) await t.bulkAdd(filas)
    }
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
