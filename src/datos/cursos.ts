import { db, nuevoId } from './db.ts'
import type { Curso } from './tipos.ts'

export type DatosCurso = Omit<Curso, 'id' | 'estado' | 'creado' | 'actualizado' | 'terminado'>

export async function crearCurso(datos: DatosCurso): Promise<string> {
  const ahora = new Date().toISOString()
  const id = nuevoId()
  await db.cursos.add({ ...datos, id, estado: 'activo', creado: ahora, actualizado: ahora })
  return id
}

export async function editarCurso(id: string, datos: DatosCurso): Promise<void> {
  await db.cursos.update(id, { ...datos, actualizado: new Date().toISOString() })
}

// Modo mantenimiento: el curso no se borra y seguirá en el repaso con intervalos largos.
export async function terminarCurso(id: string): Promise<void> {
  const ahora = new Date().toISOString()
  await db.cursos.update(id, { estado: 'mantenimiento', terminado: ahora, actualizado: ahora })
}

export async function reactivarCurso(id: string): Promise<void> {
  await db.cursos.update(id, { estado: 'activo', terminado: undefined, actualizado: new Date().toISOString() })
}

// Solo se borran cursos activos (por ejemplo, creados por error).
// Se borran también sus temas, tarjetas, intentos, carpetas y fuentes (con sus archivos y textos).
export async function borrarCurso(id: string): Promise<void> {
  const curso = await db.cursos.get(id)
  if (!curso) return
  if (curso.estado === 'mantenimiento') throw new Error('Los cursos en mantenimiento no se borran.')
  await db.transaction('rw', [db.cursos, db.temas, db.tarjetas, db.intentos, db.carpetas, db.fuentes, db.archivos, db.paginas, db.partes, db.generaciones], async () => {
    const temas = await db.temas.where('cursoId').equals(id).primaryKeys()
    await db.generaciones.where('temaId').anyOf(temas).delete()
    const fuentes = await db.fuentes.where('cursoId').equals(id).primaryKeys()
    await db.paginas.where('fuenteId').anyOf(fuentes).delete()
    await db.archivos.bulkDelete(fuentes)
    await db.partes.where('cursoId').equals(id).delete()
    await db.fuentes.bulkDelete(fuentes)
    await db.carpetas.where('cursoId').equals(id).delete()
    await db.temas.where('cursoId').equals(id).delete()
    await db.tarjetas.where('cursoId').equals(id).delete()
    await db.intentos.where('cursoId').equals(id).delete()
    await db.cursos.delete(id)
  })
}
