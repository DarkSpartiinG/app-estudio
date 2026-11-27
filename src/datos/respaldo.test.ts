import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db.ts'
import { borrarCurso, crearCurso, editarCurso, terminarCurso, type DatosCurso } from './cursos.ts'
import {
  crearRespaldo,
  ErrorRespaldo,
  leerRespaldo,
  leerUltimoRespaldo,
  marcarRespaldo,
  necesitaRespaldo,
  nombreArchivo,
  restaurarRespaldo,
  resumirRespaldo,
} from './respaldo.ts'

const base: DatosCurso = {
  nombre: 'Cálculo Integral',
  ciclo: '2026-2',
  tipos: ['teoria', 'calculo'],
  dificultad: 4,
  horasSemana: 5,
  metaRecuerdo: 0.9,
  examenes: [
    { id: 'p', nombre: 'Parcial', fecha: '2026-12-10' },
    { id: 'f', nombre: 'Final', fecha: '2027-01-20' },
  ],
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('respaldo', () => {
  it('exportar y luego importar devuelve exactamente los mismos datos', async () => {
    const a = await crearCurso(base)
    const b = await crearCurso({ ...base, nombre: 'Física I', tipos: ['ejercicios'], examenes: [] })
    await terminarCurso(b)
    const antes = await db.cursos.orderBy('id').toArray()

    const texto = JSON.stringify(await crearRespaldo())

    // Se cambia todo: un curso borrado, otro editado y uno nuevo.
    await borrarCurso(a)
    await editarCurso(b, { ...base, nombre: 'Otro nombre' })
    await crearCurso({ ...base, nombre: 'Curso que debe desaparecer' })

    await restaurarRespaldo(leerRespaldo(texto))
    const despues = await db.cursos.orderBy('id').toArray()
    expect(despues).toEqual(antes)
  })

  it('el resumen cuenta cursos y cursos en mantenimiento', async () => {
    await crearCurso(base)
    await terminarCurso(await crearCurso({ ...base, nombre: 'Química' }))
    const r = await crearRespaldo()
    expect(resumirRespaldo(r)).toMatchObject({ cursos: 2, enMantenimiento: 1 })
    expect(r.incluyeFuentes).toBe(false)
  })

  it('no incluye los datos propios del dispositivo', async () => {
    await marcarRespaldo('2026-11-01T00:00:00.000Z')
    const r = await crearRespaldo()
    expect(r.tablas.dispositivo).toBeUndefined()
  })

  it('al importar marca la fecha del último respaldo', async () => {
    const texto = JSON.stringify(await crearRespaldo())
    expect(await leerUltimoRespaldo()).toBeUndefined()
    await restaurarRespaldo(leerRespaldo(texto))
    expect(await leerUltimoRespaldo()).toBeTypeOf('string')
  })

  it('rechaza archivos que no son respaldos sin tocar los datos', async () => {
    await crearCurso(base)
    for (const malo of ['hola', '{}', '[]', '{"app":"otra","formato":1,"tablas":{}}', '{"app":"app-estudio","tablas":{}}']) {
      expect(() => leerRespaldo(malo)).toThrow(ErrorRespaldo)
    }
    expect(await db.cursos.count()).toBe(1)
  })

  it('rechaza un curso incompleto', () => {
    const texto = JSON.stringify({ app: 'app-estudio', formato: 1, creado: '', incluyeFuentes: false, tablas: { cursos: [{ id: 'x' }] } })
    expect(() => leerRespaldo(texto)).toThrow(/curso incompleto/)
  })

  it('rechaza respaldos de una versión más nueva de la app', () => {
    const texto = JSON.stringify({ app: 'app-estudio', formato: 99, creado: '', incluyeFuentes: false, tablas: {} })
    expect(() => leerRespaldo(texto)).toThrow(/versión más nueva/)
  })

  it('nombra el archivo con la fecha, la hora y los minutos (hora local)', () => {
    expect(nombreArchivo(new Date(2026, 10, 27, 9, 21))).toBe('respaldo-estudio-2026-11-27-0921.json')
    expect(nombreArchivo(new Date(2026, 0, 5, 23, 7))).toBe('respaldo-estudio-2026-01-05-2307.json')
    expect(nombreArchivo(new Date(2026, 10, 27, 0, 0))).toBe('respaldo-estudio-2026-11-27-0000.json')
  })

  it('usa la hora de Lima: 8:05 p. m. del 27 no pasa al día 28', () => {
    // 2026-11-28 01:05 en hora universal = 2026-11-27 20:05 en Lima.
    expect(nombreArchivo(new Date('2026-11-28T01:05:00Z'))).toBe('respaldo-estudio-2026-11-27-2005.json')
  })
})

describe('aviso de respaldo', () => {
  const ahora = new Date('2026-11-27T12:00:00Z')
  it('no avisa si no hay cursos', () => {
    expect(necesitaRespaldo(false, undefined, ahora)).toBe(false)
  })
  it('avisa si nunca se hizo un respaldo', () => {
    expect(necesitaRespaldo(true, undefined, ahora)).toBe(true)
  })
  it('avisa a partir de los 7 días', () => {
    expect(necesitaRespaldo(true, '2026-11-21T12:00:00Z', ahora)).toBe(false)
    expect(necesitaRespaldo(true, '2026-11-20T12:00:00Z', ahora)).toBe(true)
  })
})

describe('cursos', () => {
  it('no deja borrar un curso en mantenimiento', async () => {
    const id = await crearCurso(base)
    await terminarCurso(id)
    await expect(borrarCurso(id)).rejects.toThrow()
    expect(await db.cursos.count()).toBe(1)
  })
})
