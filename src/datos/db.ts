import Dexie, { type EntityTable } from 'dexie'
import type { Curso, DatoDispositivo } from './tipos.ts'

// Base de datos del navegador (IndexedDB). Vive solo en este dispositivo.
export const db = new Dexie('app-estudio') as Dexie & {
  cursos: EntityTable<Curso, 'id'>
  dispositivo: EntityTable<DatoDispositivo, 'clave'>
}

db.version(1).stores({
  cursos: 'id, estado',
  dispositivo: 'clave',
})

// Tablas que no entran en el respaldo porque describen solo a este dispositivo.
export const TABLAS_LOCALES = new Set(['dispositivo'])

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
