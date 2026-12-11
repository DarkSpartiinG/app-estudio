import { db, nuevoId } from './db.ts'
import type { Carpeta, Fuente } from './tipos.ts'

// Carpetas propias de un curso, de un solo nivel. La carpeta no "contiene" archivos: cada fuente dice
// en qué carpeta está. Por eso mover o borrar una carpeta nunca toca los PDF, las páginas ni los temas.

const comparar = (a: string, b: string) => a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' })

export async function carpetasDelCurso(cursoId: string): Promise<Carpeta[]> {
  return (await db.carpetas.where('cursoId').equals(cursoId).toArray()).sort((a, b) => comparar(a.nombre, b.nombre))
}

// Dos carpetas con el mismo nombre no se podrían distinguir al mover una fuente.
async function nombreLibre(cursoId: string, nombre: string, salvo?: string): Promise<string> {
  const limpio = nombre.trim()
  if (!limpio) throw new Error('Escribe el nombre de la carpeta.')
  const iguales = (n: string) => n.toLocaleLowerCase('es') === limpio.toLocaleLowerCase('es')
  if ((await carpetasDelCurso(cursoId)).some((c) => c.id !== salvo && iguales(c.nombre))) throw new Error(`Ya hay una carpeta llamada “${limpio}” en este curso.`)
  return limpio
}

export async function crearCarpeta(cursoId: string, nombre: string, ahora = new Date()): Promise<string> {
  return db.transaction('rw', db.carpetas, async () => {
    const id = nuevoId()
    await db.carpetas.add({ id, cursoId, nombre: await nombreLibre(cursoId, nombre), creado: ahora.toISOString() })
    return id
  })
}

export async function renombrarCarpeta(id: string, nombre: string): Promise<void> {
  await db.transaction('rw', db.carpetas, async () => {
    const carpeta = await db.carpetas.get(id)
    if (!carpeta) throw new Error('La carpeta no existe.')
    await db.carpetas.update(id, { nombre: await nombreLibre(carpeta.cursoId, nombre, id) })
  })
}

// Mueve fuentes a una carpeta de su mismo curso, o las deja sueltas en el curso (null).
export async function moverFuentes(fuenteIds: string[], carpetaId: string | null): Promise<void> {
  await db.transaction('rw', db.carpetas, db.fuentes, async () => {
    const carpeta = carpetaId === null ? null : await db.carpetas.get(carpetaId)
    if (carpeta === undefined) throw new Error('Esa carpeta ya no existe.')
    const fuentes = (await db.fuentes.bulkGet(fuenteIds)).filter((f): f is Fuente => !!f)
    if (carpeta && fuentes.some((f) => f.cursoId !== carpeta.cursoId)) throw new Error('Solo se puede mover dentro del mismo curso.')
    for (const f of fuentes) await db.fuentes.update(f.id, { carpetaId: carpeta?.id })
  })
}

// Borra solo la carpeta: sus fuentes vuelven al curso, enteras.
export async function borrarCarpeta(id: string): Promise<void> {
  await db.transaction('rw', db.carpetas, db.fuentes, async () => {
    const carpeta = await db.carpetas.get(id)
    if (!carpeta) return
    await db.fuentes.where('cursoId').equals(carpeta.cursoId).filter((f) => f.carpetaId === id).modify((f) => {
      delete f.carpetaId
    })
    await db.carpetas.delete(id)
  })
}

// Reparte las fuentes: las de cada carpeta y las sueltas. Si una apunta a una carpeta que ya no está,
// cuenta como suelta: así ninguna fuente puede quedar escondida.
export function repartirFuentes(fuentes: Fuente[], carpetas: Carpeta[]): { porCarpeta: Map<string, Fuente[]>; sueltas: Fuente[] } {
  const porCarpeta = new Map<string, Fuente[]>(carpetas.map((c) => [c.id, []]))
  const sueltas: Fuente[] = []
  for (const f of fuentes) (porCarpeta.get(f.carpetaId ?? '') ?? sueltas).push(f)
  return { porCarpeta, sueltas }
}
