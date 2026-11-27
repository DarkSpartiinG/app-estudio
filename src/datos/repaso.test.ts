import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db.ts'
import { borrarCurso, crearCurso, type DatosCurso } from './cursos.ts'
import { colaDeHoy, corregirNota, crearTarjeta, guardarTope, leerTope, registrarRespuesta, ultimoDiaDeEstudio } from './repaso.ts'
import { crearRespaldo, leerRespaldo, restaurarRespaldo } from './respaldo.ts'

const lima = (fechaHora: string) => new Date(`${fechaHora}-05:00`)

const base: DatosCurso = {
  nombre: 'Física I',
  ciclo: '2026-2',
  tipos: ['teoria', 'ejercicios'],
  dificultad: 4,
  horasSemana: 5,
  metaRecuerdo: 0.9,
  examenes: [],
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('registro de intentos', () => {
  it('guarda la nueva memoria y todos los datos del intento', async () => {
    const cursoId = await crearCurso(base)
    const id = await crearTarjeta({ cursoId, temaId: 'cinematica', tipo: 'pregunta' })
    const ahora = lima('2026-11-27T22:30:00')
    const intento = await registrarRespuesta({ tarjetaId: id, nota: 'bien', resultado: 'correcta', segundos: 42 }, ahora)

    expect(intento).toMatchObject({
      tarjetaId: id,
      cursoId,
      temaId: 'cinematica',
      tipo: 'pregunta',
      fecha: ahora.toISOString(),
      dia: '2026-11-27',
      resultado: 'correcta',
      nota: 'bien',
      segundos: 42,
      corregida: false,
    })
    const t = await db.tarjetas.get(id)
    expect(t!.memoria).toEqual(intento.memoriaDespues)
    expect(t!.memoria.lastReviewAt).toBe(ahora.toISOString())
    expect(await ultimoDiaDeEstudio()).toBe('2026-11-27')
  })

  it('a la 1 a. m. el intento cuenta para el día anterior', async () => {
    const cursoId = await crearCurso(base)
    const id = await crearTarjeta({ cursoId, temaId: 't', tipo: 'pregunta' })
    await registrarRespuesta({ tarjetaId: id, nota: 'bien', resultado: 'correcta' }, lima('2026-11-28T01:00:00'))
    expect(await ultimoDiaDeEstudio()).toBe('2026-11-27')
  })
})

describe('corregir la nota', () => {
  it('rehace la memoria desde antes del intento y marca que se corrigió', async () => {
    const cursoId = await crearCurso(base)
    const id = await crearTarjeta({ cursoId, temaId: 't', tipo: 'explicacion' })
    const ahora = lima('2026-11-27T10:00:00')
    const malo = await registrarRespuesta({ tarjetaId: id, nota: 'olvidado', resultado: 'abierta' }, ahora)
    const corregido = await corregirNota(malo.id, 'bien')

    expect(corregido.corregida).toBe(true)
    expect(corregido.nota).toBe('bien')
    expect(corregido.memoriaAntes).toEqual(malo.memoriaAntes)
    expect(corregido.memoriaDespues.scheduledDays).toBeGreaterThan(malo.memoriaDespues.scheduledDays)
    expect((await db.tarjetas.get(id))!.memoria).toEqual(corregido.memoriaDespues)
    expect(await db.intentos.count()).toBe(1)
  })

  it('solo se puede corregir la última nota de cada pregunta', async () => {
    const cursoId = await crearCurso(base)
    const id = await crearTarjeta({ cursoId, temaId: 't', tipo: 'pregunta' })
    const primero = await registrarRespuesta({ tarjetaId: id, nota: 'bien', resultado: 'correcta' }, lima('2026-11-20T10:00:00'))
    await registrarRespuesta({ tarjetaId: id, nota: 'bien', resultado: 'correcta' }, lima('2026-11-27T10:00:00'))
    await expect(corregirNota(primero.id, 'facil')).rejects.toThrow(/última nota/)
  })
})

describe('cola guardada', () => {
  it('lo que no entra en el tope se guarda como aplazado, y la cola sale igual si se vuelve a pedir', async () => {
    // El último estudio fue el 1 de noviembre: hoy hay atraso y se usa la mitad del tope (10 → 5).
    await guardarTope(10)
    const cursoId = await crearCurso(base)
    for (let i = 0; i < 8; i++) {
      const id = await crearTarjeta({ cursoId, temaId: 't', tipo: 'pregunta' })
      await registrarRespuesta({ tarjetaId: id, nota: 'bien', resultado: 'correcta' }, lima('2026-11-01T10:00:00'))
    }
    const ahora = lima('2026-11-27T10:00:00')
    const primera = await colaDeHoy(ahora)
    expect(primera.atraso).toBe(true)
    expect(primera.tope).toBe(5)
    expect(primera.hoy).toHaveLength(5)
    expect(primera.aplazar).toHaveLength(3)
    expect(await db.tarjetas.filter((t) => t.aplazadaHasta !== undefined).count()).toBe(3)

    const segunda = await colaDeHoy(ahora)
    expect(segunda.hoy.map((e) => e.tarjeta.id)).toEqual(primera.hoy.map((e) => e.tarjeta.id))
    expect(segunda.aplazar).toHaveLength(0)
  })

  it('al repasar una tarjeta aplazada, deja de estar aplazada', async () => {
    const cursoId = await crearCurso(base)
    const id = await crearTarjeta({ cursoId, temaId: 't', tipo: 'pregunta' })
    await db.tarjetas.update(id, { aplazadaHasta: '2026-11-29' })
    await registrarRespuesta({ tarjetaId: id, nota: 'bien', resultado: 'correcta' }, lima('2026-11-27T10:00:00'))
    expect((await db.tarjetas.get(id))!.aplazadaHasta).toBeUndefined()
  })
})

describe('tope diario en Ajustes', () => {
  it('por defecto son 20 minutos y se puede cambiar', async () => {
    expect(await leerTope()).toBe(20)
    await guardarTope(35)
    expect(await leerTope()).toBe(35)
  })

  it('rechaza valores fuera de 5 a 180 minutos o con decimales', async () => {
    for (const malo of [0, 4, 181, 12.5, Number.NaN]) await expect(guardarTope(malo)).rejects.toThrow()
    expect(await leerTope()).toBe(20)
  })
})

describe('borrar un curso y respaldo', () => {
  it('borrar un curso borra también sus tarjetas e intentos, y no los de otros cursos', async () => {
    const a = await crearCurso(base)
    const b = await crearCurso({ ...base, nombre: 'Química' })
    const ta = await crearTarjeta({ cursoId: a, temaId: 't', tipo: 'pregunta' })
    const tb = await crearTarjeta({ cursoId: b, temaId: 't', tipo: 'pregunta' })
    await registrarRespuesta({ tarjetaId: ta, nota: 'bien', resultado: 'correcta' })
    await registrarRespuesta({ tarjetaId: tb, nota: 'bien', resultado: 'correcta' })
    await borrarCurso(a)
    expect(await db.tarjetas.toArray()).toHaveLength(1)
    expect((await db.intentos.toArray()).map((i) => i.cursoId)).toEqual([b])
  })

  it('el respaldo lleva tarjetas, intentos y el tope, y vuelven idénticos', async () => {
    await guardarTope(30)
    const cursoId = await crearCurso(base)
    const id = await crearTarjeta({ cursoId, temaId: 't', tipo: 'ejercicio' })
    await registrarRespuesta({ tarjetaId: id, nota: 'dificil', resultado: 'correcta', segundos: 300 })
    const antes = { t: await db.tarjetas.toArray(), i: await db.intentos.toArray() }

    const texto = JSON.stringify(await crearRespaldo())
    await Promise.all([db.tarjetas.clear(), db.intentos.clear(), db.ajustes.clear()])
    await restaurarRespaldo(leerRespaldo(texto))

    expect(await db.tarjetas.toArray()).toEqual(antes.t)
    expect(await db.intentos.toArray()).toEqual(antes.i)
    expect(await leerTope()).toBe(30)
    // Después de importar, el motor sigue funcionando con esas tarjetas.
    await expect(registrarRespuesta({ tarjetaId: id, nota: 'bien', resultado: 'correcta' })).resolves.toBeTruthy()
  })

  it('rechaza un respaldo con una pregunta incompleta', () => {
    const texto = JSON.stringify({ app: 'app-estudio', formato: 1, creado: '', incluyeFuentes: false, tablas: { cursos: [], tarjetas: [{ id: 'x' }] } })
    expect(() => leerRespaldo(texto)).toThrow(/pregunta incompleta/)
  })
})
