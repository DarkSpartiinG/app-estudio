import { beforeAll, describe, expect, it } from 'vitest'
import { DefaultScheduler } from 'ts-fsrs'
import type { Curso, Memoria, Nota, Tarjeta, TipoActividad } from '../datos/tipos.ts'
import { diasEntre } from '../datos/fechas.ts'
import { diaDeEstudio, inicioDelDia, sumarDias } from './dia.ts'
import { calificar, esNueva, medidorDeRecuerdo, memoriaNueva, metaDelDia, notaDeRespuesta, type MedidorRecuerdo } from './memoria.ts'
import { armarCola, repetirAlFinal } from './cola.ts'
import { avance } from './avance.ts'

// Todas las horas son de Lima (vitest.config.ts fija TZ=America/Lima).
const lima = (fechaHora: string) => new Date(`${fechaHora}-05:00`)
const HOY = lima('2026-11-27T10:00:00')

function curso(cambios: Partial<Curso> = {}): Curso {
  return {
    id: 'calculo',
    nombre: 'Cálculo',
    ciclo: '2026-2',
    tipos: ['calculo'],
    dificultad: 3,
    horasSemana: 4,
    metaRecuerdo: 0.9,
    examenes: [],
    estado: 'activo',
    creado: '',
    actualizado: '',
    ...cambios,
  }
}

function tarjeta(id: string, memoria: Memoria, cambios: Partial<Tarjeta> = {}): Tarjeta {
  return { id, cursoId: 'calculo', temaId: 'tema-1', tipo: 'pregunta', pregunta: '', respuesta: '', origen: 'manual', memoria, creado: '', ...cambios }
}

// Repasa una tarjeta varias veces, cada vez el día que le toca (a las 10 a. m.).
async function repasar(id: string, notas: Nota[], c: Curso, inicio = HOY) {
  let m = memoriaNueva(inicio)
  let ahora = inicio
  const intervalos: number[] = []
  for (const nota of notas) {
    m = await calificar(m, id, nota, c, ahora)
    intervalos.push(m.scheduledDays)
    const siguiente = diaDeEstudio(new Date(m.dueAt))
    ahora = new Date(inicioDelDia(siguiente).getTime() + 6 * 3_600_000)
  }
  return { memoria: m, intervalos, siguienteRepaso: ahora }
}

const diasHastaRepaso = (m: Memoria, ahora: Date) => diasEntre(diaDeEstudio(ahora), diaDeEstudio(new Date(m.dueAt)))

let recuerdoDe: MedidorRecuerdo
beforeAll(async () => {
  recuerdoDe = await medidorDeRecuerdo()
})

describe('día de estudio (empieza a las 4 a. m.)', () => {
  it('a la 1 a. m. todavía es el día anterior; a las 4 a. m. ya es el nuevo día', () => {
    expect(diaDeEstudio(lima('2026-11-28T01:00:00'))).toBe('2026-11-27')
    expect(diaDeEstudio(lima('2026-11-28T03:59:00'))).toBe('2026-11-27')
    expect(diaDeEstudio(lima('2026-11-28T04:00:00'))).toBe('2026-11-28')
  })
  it('suma días cruzando de mes y de año', () => {
    expect(sumarDias('2026-12-30', 3)).toBe('2027-01-02')
    expect(sumarDias('2026-12-01', -1)).toBe('2026-11-30')
  })
})

describe('tema nuevo', () => {
  it('una tarjeta nueva tiene la misma memoria vacía que crea ts-fsrs', async () => {
    const s = await DefaultScheduler({ version: 'FSRS-6', enableShortTerm: false })
    const { cardId: _, dueAt, ...resto } = s.newCard({ now: HOY }) as unknown as Record<string, unknown>
    const nuestra = memoriaNueva(HOY)
    expect({ ...nuestra, dueAt: undefined }).toEqual({ ...resto, dueAt: undefined })
    expect(nuestra.dueAt).toBe((dueAt as Date).toISOString())
    expect(esNueva(nuestra)).toBe(true)
  })

  it('una tarjeta nueva no entra en la cola de repaso y su tema cuenta como "nuevo"', () => {
    const t = tarjeta('n1', memoriaNueva(HOY))
    const cola = armarCola({ tarjetas: [t], cursos: [curso()], ahora: HOY, topeMinutos: 20, ultimoDiaEstudio: null, recuerdoDe })
    expect(cola.hoy).toHaveLength(0)
    expect(avance([t], curso(), HOY, recuerdoDe)).toEqual({ estado: 'nuevo', porcentaje: null })
    expect(avance([], curso(), HOY, recuerdoDe)).toEqual({ estado: 'nuevo', porcentaje: null })
  })

  it('la primera vez: "bien" vuelve en unos días; "olvidado" vuelve mañana', async () => {
    const bien = await calificar(memoriaNueva(HOY), 'a', 'bien', curso(), HOY)
    const olvidado = await calificar(memoriaNueva(HOY), 'a', 'olvidado', curso(), HOY)
    expect(diasHastaRepaso(bien, HOY)).toBeGreaterThanOrEqual(2)
    expect(diasHastaRepaso(olvidado, HOY)).toBe(1)
    expect(esNueva(bien)).toBe(false)
  })
})

describe('repaso bien respondido', () => {
  it('cada "bien" alarga el tiempo hasta el próximo repaso', async () => {
    const { intervalos } = await repasar('b1', ['bien', 'bien', 'bien', 'bien'], curso())
    for (let i = 1; i < intervalos.length; i++) expect(intervalos[i]).toBeGreaterThan(intervalos[i - 1])
  })

  it('justo después recuerdas casi todo, y el día del repaso estás cerca de tu meta (90%)', async () => {
    const { memoria } = await repasar('b2', ['bien', 'bien', 'bien'], curso())
    expect(recuerdoDe(memoria, new Date(memoria.lastReviewAt!))).toBeCloseTo(1, 5)
    const elDia = recuerdoDe(memoria, new Date(memoria.dueAt))!
    expect(elDia).toBeGreaterThan(0.85)
    expect(elDia).toBeLessThan(0.95)
  })

  it('a más fácil la nota, más lejos el próximo repaso', async () => {
    const { memoria, siguienteRepaso } = await repasar('b3', ['bien', 'bien'], curso())
    const dias = await Promise.all(
      (['olvidado', 'dificil', 'bien', 'facil'] as Nota[]).map(async (n) =>
        diasHastaRepaso(await calificar(memoria, 'b3', n, curso(), siguienteRepaso), siguienteRepaso),
      ),
    )
    expect(dias[0]).toBe(1)
    expect(dias[1]).toBeLessThan(dias[2])
    expect(dias[2]).toBeLessThan(dias[3])
  })

  it('correcta = "bien", incorrecta = "olvidado", y tras acertar se puede afinar', () => {
    expect(notaDeRespuesta(true)).toBe('bien')
    expect(notaDeRespuesta(false)).toBe('olvidado')
    expect(notaDeRespuesta(true, 'me-costo')).toBe('dificil')
    expect(notaDeRespuesta(true, 'muy-facil')).toBe('facil')
    expect(notaDeRespuesta(false, 'muy-facil')).toBe('olvidado')
  })
})

describe('repaso mal respondido', () => {
  it('si olvidas algo que ya sabías, vuelve mañana, baja su estabilidad y cuenta un olvido', async () => {
    const { memoria, siguienteRepaso } = await repasar('m1', ['bien', 'bien', 'bien'], curso())
    const despues = await calificar(memoria, 'm1', 'olvidado', curso(), siguienteRepaso)
    expect(diasHastaRepaso(despues, siguienteRepaso)).toBe(1)
    expect(despues.stability).toBeLessThan(memoria.stability)
    expect(despues.lapses).toBe(memoria.lapses + 1)
  })

  it('si fallas en la sesión, vuelve una sola vez al final', () => {
    const repetidas = new Set<string>()
    let pendientes = repetirAlFinal(['x', 'y'], 'a', repetidas)
    expect(pendientes).toEqual(['x', 'y', 'a'])
    repetidas.add('a')
    pendientes = repetirAlFinal(pendientes.slice(1), 'a', repetidas)
    expect(pendientes).toEqual(['y', 'a'])
    expect(repetirAlFinal(['y'], 'a', repetidas)).toEqual(['y'])
  })
})

describe('atraso de varios días', () => {
  async function vencidas(n: number) {
    const lista: Tarjeta[] = []
    for (let i = 0; i < n; i++) {
      const m = await calificar(memoriaNueva(lima('2026-11-01T10:00:00')), `t${String(i).padStart(2, '0')}`, 'bien', curso(), lima('2026-11-01T10:00:00'))
      lista.push(tarjeta(`t${String(i).padStart(2, '0')}`, m))
    }
    return lista
  }

  it('con 3 días completos sin estudiar hay atraso y hoy solo se usa la mitad del tope', async () => {
    const t = await vencidas(30)
    // Último estudio el 23; faltó el 24, 25 y 26 (3 días); hoy es 27.
    const cola = armarCola({ tarjetas: t, cursos: [curso()], ahora: HOY, topeMinutos: 20, ultimoDiaEstudio: '2026-11-23', recuerdoDe })
    expect(cola.atraso).toBe(true)
    expect(cola.diasSinEstudiar).toBe(3)
    expect(cola.tope).toBe(10)
    expect(cola.minutosHoy).toBe(10)
    expect(cola.hoy).toHaveLength(10)
  })

  it('con 2 días sin estudiar no hay atraso; si nunca estudiaste, tampoco', async () => {
    const t = await vencidas(5)
    const dos = armarCola({ tarjetas: t, cursos: [curso()], ahora: HOY, topeMinutos: 20, ultimoDiaEstudio: '2026-11-24', recuerdoDe })
    expect(dos.atraso).toBe(false)
    expect(dos.diasSinEstudiar).toBe(2)
    const nunca = armarCola({ tarjetas: t, cursos: [curso()], ahora: HOY, topeMinutos: 20, ultimoDiaEstudio: null, recuerdoDe })
    expect(nunca.atraso).toBe(false)
    expect(nunca.diasSinEstudiar).toBeNull()
  })

  it('lo que no entra se reparte en los 5 días siguientes, sin pasar del tope de cada día', async () => {
    const t = await vencidas(30)
    const cola = armarCola({ tarjetas: t, cursos: [curso()], ahora: HOY, topeMinutos: 20, ultimoDiaEstudio: '2026-11-23', recuerdoDe })
    expect(cola.aplazar).toHaveLength(20)
    const porDia = new Map<string, number>()
    for (const a of cola.aplazar) porDia.set(a.hasta, (porDia.get(a.hasta) ?? 0) + 1)
    for (const [dia, n] of porDia) {
      expect(dia > cola.dia && dia <= sumarDias(cola.dia, 5)).toBe(true)
      expect(n).toBeLessThanOrEqual(20)
    }
  })

  it('repasar con atraso no castiga de más: un "bien" tardío da un intervalo igual o mayor', async () => {
    const { memoria, siguienteRepaso } = await repasar('r1', ['bien', 'bien'], curso())
    const aTiempo = await calificar(memoria, 'r1', 'bien', curso(), siguienteRepaso)
    const tarde = new Date(siguienteRepaso.getTime() + 10 * 86_400_000)
    const conAtraso = await calificar(memoria, 'r1', 'bien', curso(), tarde)
    expect(conAtraso.scheduledDays).toBeGreaterThanOrEqual(aTiempo.scheduledDays)
  })
})

describe('tope diario', () => {
  it('no pasa del tope en minutos y estima según el tipo de actividad', async () => {
    const m = await calificar(memoriaNueva(lima('2026-11-01T10:00:00')), 'x', 'bien', curso(), lima('2026-11-01T10:00:00'))
    const tipos: TipoActividad[] = ['ejercicio', 'ejercicio', 'explicacion', 'pregunta', 'pregunta', 'relacionar']
    const t = tipos.map((tipo, i) => tarjeta(`e${i}`, m, { tipo }))
    const cola = armarCola({ tarjetas: t, cursos: [curso()], ahora: HOY, topeMinutos: 12, ultimoDiaEstudio: '2026-11-26', recuerdoDe })
    expect(cola.minutosHoy).toBeLessThanOrEqual(12)
    expect(cola.hoy.map((e) => e.minutos).reduce((a, b) => a + b, 0)).toBe(cola.minutosHoy)
    expect(cola.hoy.length + cola.aplazar.length).toBe(6)
  })

  it('si lo primero ya no entra en el tope, igual se hace una cosa', async () => {
    const m = await calificar(memoriaNueva(lima('2026-11-01T10:00:00')), 'x', 'bien', curso(), lima('2026-11-01T10:00:00'))
    const cola = armarCola({ tarjetas: [tarjeta('grande', m, { tipo: 'ejercicio' })], cursos: [curso()], ahora: HOY, topeMinutos: 3, ultimoDiaEstudio: null, recuerdoDe })
    expect(cola.hoy).toHaveLength(1)
  })

  it('primero va lo que menos recuerdas', async () => {
    const debil = await calificar(memoriaNueva(lima('2026-10-01T10:00:00')), 'debil', 'bien', curso(), lima('2026-10-01T10:00:00'))
    const fuerte = await calificar(memoriaNueva(lima('2026-11-20T10:00:00')), 'fuerte', 'bien', curso(), lima('2026-11-20T10:00:00'))
    const t = [tarjeta('fuerte', fuerte), tarjeta('debil', debil)]
    const cola = armarCola({ tarjetas: t, cursos: [curso()], ahora: HOY, topeMinutos: 1, ultimoDiaEstudio: null, recuerdoDe })
    expect(recuerdoDe(debil, HOY)!).toBeLessThan(recuerdoDe(fuerte, HOY)!)
    expect(cola.hoy.map((e) => e.tarjeta.id)).toEqual(['debil'])
    expect(cola.aplazar.map((a) => a.tarjetaId)).toEqual(['fuerte'])
  })

  it('si recuerdas igual, va primero el curso con examen más cercano; los cursos se mezclan', async () => {
    const m = await calificar(memoriaNueva(lima('2026-11-01T10:00:00')), 'x', 'bien', curso(), lima('2026-11-01T10:00:00'))
    const lejos = curso({ id: 'lejos', examenes: [{ id: '1', nombre: 'Final', fecha: '2027-01-20' }] })
    const cerca = curso({ id: 'cerca', examenes: [{ id: '2', nombre: 'Parcial', fecha: '2026-12-03' }] })
    const sinExamen = curso({ id: 'sin' })
    const t = [
      tarjeta('a', m, { cursoId: 'sin' }),
      tarjeta('b', m, { cursoId: 'lejos' }),
      tarjeta('c', m, { cursoId: 'cerca' }),
    ]
    const cola = armarCola({ tarjetas: t, cursos: [lejos, cerca, sinExamen], ahora: HOY, topeMinutos: 20, ultimoDiaEstudio: null, recuerdoDe })
    expect(cola.hoy.map((e) => e.tarjeta.cursoId)).toEqual(['cerca', 'lejos', 'sin'])
  })

  it('una tarjeta aplazada no aparece antes del día al que se movió', async () => {
    const m = await calificar(memoriaNueva(lima('2026-11-01T10:00:00')), 'x', 'bien', curso(), lima('2026-11-01T10:00:00'))
    const t = [tarjeta('ap', m, { aplazadaHasta: '2026-11-29' })]
    const datos = { cursos: [curso()], topeMinutos: 20, ultimoDiaEstudio: null, recuerdoDe }
    expect(armarCola({ ...datos, tarjetas: t, ahora: HOY }).hoy).toHaveLength(0)
    expect(armarCola({ ...datos, tarjetas: t, ahora: lima('2026-11-29T10:00:00') }).hoy).toHaveLength(1)
  })

  it('al repartir, salta los días que ya están llenos', async () => {
    const vieja = await calificar(memoriaNueva(lima('2026-11-01T10:00:00')), 'v', 'bien', curso(), lima('2026-11-01T10:00:00'))
    // Mañana ya tiene 20 minutos de repasos que le tocan por su cuenta.
    const manana = { ...vieja, dueAt: inicioDelDia('2026-11-28').toISOString() }
    const t = [
      ...Array.from({ length: 20 }, (_, i) => tarjeta(`m${i}`, manana)),
      tarjeta('hoy1', vieja),
      tarjeta('hoy2', vieja),
    ]
    const cola = armarCola({ tarjetas: t, cursos: [curso()], ahora: HOY, topeMinutos: 1, ultimoDiaEstudio: null, recuerdoDe })
    expect(cola.hoy).toHaveLength(1)
    expect(cola.aplazar).toEqual([{ tarjetaId: 'hoy2', hasta: '2026-11-29' }])
  })
})

describe('modo mantenimiento', () => {
  const terminado = curso({ estado: 'mantenimiento', examenes: [{ id: '1', nombre: 'Final', fecha: '2026-12-01' }] })

  it('usa meta de 80% e ignora los exámenes', () => {
    expect(metaDelDia(terminado, '2026-11-30')).toBe(0.8)
  })

  it('si lo recuerdas, el próximo repaso es en 30 días o más', async () => {
    for (const nota of ['dificil', 'bien', 'facil'] as Nota[]) {
      const m = await calificar(memoriaNueva(HOY), 'mt', nota, terminado, HOY)
      expect(diasHastaRepaso(m, HOY)).toBeGreaterThanOrEqual(30)
    }
  })

  it('si lo olvidas, vuelve mañana para reaprenderlo', async () => {
    const m = await calificar(memoriaNueva(HOY), 'mt', 'olvidado', terminado, HOY)
    expect(diasHastaRepaso(m, HOY)).toBe(1)
  })

  it('sigue entrando en la cola de repaso', async () => {
    const m = await calificar(memoriaNueva(lima('2026-09-01T10:00:00')), 'mt', 'bien', terminado, lima('2026-09-01T10:00:00'))
    const cola = armarCola({ tarjetas: [tarjeta('mt', m)], cursos: [terminado], ahora: HOY, topeMinutos: 20, ultimoDiaEstudio: null, recuerdoDe })
    expect(cola.hoy).toHaveLength(1)
  })
})

describe('meta de recuerdo por curso', () => {
  it('una meta más alta da repasos más seguidos', async () => {
    const base = await repasar('mc', ['bien', 'bien'], curso())
    const alta = await calificar(base.memoria, 'mc', 'bien', curso({ metaRecuerdo: 0.97 }), base.siguienteRepaso)
    const baja = await calificar(base.memoria, 'mc', 'bien', curso({ metaRecuerdo: 0.8 }), base.siguienteRepaso)
    expect(alta.scheduledDays).toBeLessThan(baja.scheduledDays)
  })

  it('desde 14 días antes del examen la meta sube poco a poco de 90% a 95%', () => {
    const c = curso({ examenes: [{ id: '1', nombre: 'Final', fecha: '2026-12-31' }] })
    expect(metaDelDia(c, '2026-12-01')).toBe(0.9)
    expect(metaDelDia(c, '2026-12-17')).toBe(0.9)
    expect(metaDelDia(c, '2026-12-24')).toBe(0.93) // a mitad de camino: 0,925 redondeado
    expect(metaDelDia(c, '2026-12-31')).toBe(0.95)
    expect(metaDelDia(curso({ metaRecuerdo: 0.96, examenes: c.examenes }), '2026-12-31')).toBe(0.96)
  })

  it('si el próximo repaso cayera después del examen, se adelanta a 1–3 días antes', async () => {
    const sin = curso()
    const dias = new Set<number>()
    for (let i = 0; i < 10; i++) {
      const id = `ex${i}`
      const libre = await repasar(id, ['bien', 'bien', 'facil'], sin)
      const ahora = libre.siguienteRepaso
      // Examen en 20 días; sin examen, este "muy fácil" daría mucho más de 20 días.
      const examen = sumarDias(diaDeEstudio(ahora), 20)
      const c = curso({ examenes: [{ id: '1', nombre: 'Parcial', fecha: examen }] })
      expect((await calificar(libre.memoria, id, 'facil', sin, ahora)).scheduledDays).toBeGreaterThan(20)
      const conExamen = await calificar(libre.memoria, id, 'facil', c, ahora)
      const antes = diasEntre(diaDeEstudio(new Date(conExamen.dueAt)), examen)
      expect(antes).toBeGreaterThanOrEqual(1)
      expect(antes).toBeLessThanOrEqual(3)
      dias.add(antes)
    }
    expect(dias.size).toBeGreaterThan(1) // se reparten entre 1, 2 y 3 días antes
  })

  it('si el examen es mañana, no se mueve nada', async () => {
    const c = curso({ examenes: [{ id: '1', nombre: 'Parcial', fecha: '2026-11-28' }] })
    const m = await calificar(memoriaNueva(HOY), 'em', 'facil', c, HOY)
    expect(diasHastaRepaso(m, HOY)).toBeGreaterThan(1)
  })
})

describe('límites y azar', () => {
  it('nunca pasan más de 6 meses entre repasos', async () => {
    const { intervalos } = await repasar('max', Array<Nota>(12).fill('facil'), curso())
    expect(Math.max(...intervalos)).toBeLessThanOrEqual(182)
    expect(intervalos.at(-1)).toBeGreaterThan(150)
  })

  it('las fechas lejanas se mueven un poco al azar, pero siempre igual para la misma tarjeta', async () => {
    const finales = new Set<number>()
    for (let i = 0; i < 15; i++) finales.add((await repasar(`az${i}`, ['bien', 'bien', 'bien', 'bien'], curso())).intervalos.at(-1)!)
    expect(finales.size).toBeGreaterThan(1)
    const a = await repasar('igual', ['bien', 'bien', 'bien', 'bien'], curso())
    const b = await repasar('igual', ['bien', 'bien', 'bien', 'bien'], curso())
    expect(a.intervalos).toEqual(b.intervalos)
  })
})

describe('avance de un tema', () => {
  it('"en repaso" con el porcentaje promedio; lo que no repasaste cuenta como 0', async () => {
    const m = await calificar(memoriaNueva(HOY), 'av', 'bien', curso(), HOY)
    const t = [tarjeta('a', m), tarjeta('b', memoriaNueva(HOY))]
    expect(avance(t, curso(), HOY, recuerdoDe)).toEqual({ estado: 'en-repaso', porcentaje: 50 })
  })

  it('"dominado" si todo está repasado, por encima de la meta y a 3 semanas o más', async () => {
    const { memoria } = await repasar('dom', ['bien', 'bien', 'bien'], curso())
    expect(memoria.scheduledDays).toBeGreaterThanOrEqual(21)
    const justoDespues = new Date(memoria.lastReviewAt!)
    expect(avance([tarjeta('dom', memoria)], curso(), justoDespues, recuerdoDe).estado).toBe('dominado')
  })

  it('"se enfría" si a algo ya le tocaba repaso y no se hizo', async () => {
    const m = await calificar(memoriaNueva(HOY), 'fr', 'bien', curso(), HOY)
    const despues = new Date(new Date(m.dueAt).getTime() + 2 * 86_400_000)
    const a = avance([tarjeta('fr', m)], curso(), despues, recuerdoDe)
    expect(a.estado).toBe('se-enfria')
    expect(a.porcentaje!).toBeLessThan(90)
  })
})
