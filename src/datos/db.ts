import Dexie, { type EntityTable } from 'dexie'
import type {
  Ajuste,
  ArchivoFuente,
  Carpeta,
  ConfigProveedor,
  Consumo,
  Curso,
  DatoDispositivo,
  Fuente,
  Generacion,
  Intento,
  PaginaFuente,
  Parte,
  Tarjeta,
  Tema,
} from './tipos.ts'

// Base de datos del navegador (IndexedDB). Vive solo en este dispositivo.
export const db = new Dexie('app-estudio') as Dexie & {
  cursos: EntityTable<Curso, 'id'>
  temas: EntityTable<Tema, 'id'>
  fuentes: EntityTable<Fuente, 'id'>
  carpetas: EntityTable<Carpeta, 'id'>
  archivos: EntityTable<ArchivoFuente, 'fuenteId'>
  paginas: EntityTable<PaginaFuente, 'id'>
  partes: EntityTable<Parte, 'id'>
  tarjetas: EntityTable<Tarjeta, 'id'>
  intentos: EntityTable<Intento, 'id'>
  ajustes: EntityTable<Ajuste, 'clave'>
  dispositivo: EntityTable<DatoDispositivo, 'clave'>
  proveedores: EntityTable<ConfigProveedor, 'id'>
  consumos: EntityTable<Consumo, 'id'>
  generaciones: EntityTable<Generacion, 'id'>
}

db.version(1).stores({
  cursos: 'id, estado',
  dispositivo: 'clave',
})

// Hito 3: motor de repaso. Solo agrega tablas; no cambia los datos que ya había.
db.version(2).stores({
  tarjetas: 'id, cursoId, temaId',
  intentos: 'id, tarjetaId, cursoId, dia',
  ajustes: 'clave',
})

// Hito 4a: temario manual.
db.version(3).stores({
  temas: 'id, cursoId',
})

// Hito 4b: fuentes. El archivo va en su propia tabla para que listar fuentes no cargue los PDF.
db.version(4).stores({
  fuentes: 'id, cursoId',
  archivos: 'fuenteId',
  paginas: 'id, fuenteId',
  partes: 'id, fuenteId, cursoId, *temaIds',
})

// Hito 5: IA. "proveedores" guarda las claves: es local y NUNCA entra en el respaldo.
db.version(5).stores({
  proveedores: 'id',
  consumos: 'id, dia',
  generaciones: 'id, temaId, parteId',
})

// Hito 5b (decisión 5 de Miky, una sola vez al actualizar): se borran las preguntas de la IA que
// seguían "por revisar" (hechas con las instrucciones viejas, literales) y el registro de "ya creadas"
// de esas partes, para poder crearlas otra vez. Las preguntas aprobadas no se tocan.
db.version(6)
  .stores({ tarjetas: 'id, cursoId, temaId' })
  .upgrade((tx) => borrarPorRevisarViejas(tx.table('tarjetas'), tx.table('generaciones')))

// Carpetas de fuentes. Solo agrega una tabla: las fuentes que ya había quedan sueltas en su curso.
db.version(7).stores({
  carpetas: 'id, cursoId',
})

export async function borrarPorRevisarViejas(tarjetas: EntityTable<Tarjeta, 'id'>, generaciones: EntityTable<Generacion, 'id'>): Promise<number> {
  const pendientes = await tarjetas.filter((t) => t.revision === 'pendiente').toArray()
  const partes = new Set(pendientes.map((t) => `${t.temaId}:${t.origenFuente?.parteId}`))
  await tarjetas.bulkDelete(pendientes.map((t) => t.id))
  await generaciones.filter((g) => partes.has(`${g.temaId}:${g.parteId}`)).delete()
  return pendientes.length
}

// Tablas que no entran en el respaldo porque describen solo a este dispositivo.
export const TABLAS_LOCALES = new Set(['dispositivo', 'proveedores'])

// Tablas pesadas: solo entran en el respaldo "con fuentes".
export const TABLAS_DE_FUENTES = new Set(['archivos', 'paginas'])

// Pide al navegador que no borre los datos cuando le falte espacio.
export async function pedirAlmacenamientoPersistente(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}

export function nuevoId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
}
