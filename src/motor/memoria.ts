import { DefaultScheduler, Rating } from 'ts-fsrs'
import { diasEntre, proximoExamen } from '../datos/fechas.ts'
import type { Curso, Memoria, Nota } from '../datos/tipos.ts'
import { diaDeEstudio, inicioDelDia, sumarDias } from './dia.ts'
import {
  DIAS_ANTES_DE_EXAMEN_MAX,
  DIAS_ANTES_DE_EXAMEN_MIN,
  DIAS_MAXIMOS_ENTRE_REPASOS,
  DIAS_MINIMOS_MANTENIMIENTO,
  DIAS_SUBIDA_ANTES_DE_EXAMEN,
  META_ANTES_DE_EXAMEN,
  META_MANTENIMIENTO,
  MOVER_FECHAS_AL_AZAR,
} from './reglas.ts'

// Motor de memoria: usa ts-fsrs 6 con el modelo FSRS-6 (por días completos, sin repasos
// cada pocos minutos) y sus parámetros estándar (arranque en frío, SPEC.md).

function crearPlanificador(meta: number) {
  return DefaultScheduler({
    version: 'FSRS-6',
    desiredRetention: meta,
    enableShortTerm: false, // pregunta 9: nada de repasos a los pocos minutos
    enableFuzz: MOVER_FECHAS_AL_AZAR, // pregunta 11
    maximumInterval: DIAS_MAXIMOS_ENTRE_REPASOS, // pregunta 7
  })
}

type Planificador = Awaited<ReturnType<typeof crearPlanificador>>
type TarjetaFsrs = Parameters<Planificador['review']>[0]['card']

// Un planificador por meta (redondeada al 1%). Crearlo es barato, pero es asíncrono.
const planificadores = new Map<number, Promise<Planificador>>()
export function planificador(meta: number): Promise<Planificador> {
  const clave = Math.round(meta * 100)
  let p = planificadores.get(clave)
  if (!p) {
    p = crearPlanificador(clave / 100)
    planificadores.set(clave, p)
  }
  return p
}

const RATING: Record<Nota, typeof Rating.Again | typeof Rating.Hard | typeof Rating.Good | typeof Rating.Easy> = {
  olvidado: Rating.Again,
  dificil: Rating.Hard,
  bien: Rating.Good,
  facil: Rating.Easy,
}

// Pregunta 8: correcta = "bien", incorrecta = "olvidado"; tras acertar, Miky puede afinar.
export function notaDeRespuesta(correcta: boolean, ajuste?: 'me-costo' | 'muy-facil'): Nota {
  if (!correcta) return 'olvidado'
  if (ajuste === 'me-costo') return 'dificil'
  if (ajuste === 'muy-facil') return 'facil'
  return 'bien'
}

// Memoria de una tarjeta que nunca se repasó (igual a newCard() de ts-fsrs).
export function memoriaNueva(ahora: Date): Memoria {
  return {
    stability: 0,
    difficulty: 0,
    state: 0,
    scheduleStatus: 'new',
    dueAt: ahora.toISOString(),
    lastReviewAt: null,
    reps: 0,
    lapses: 0,
    scheduledDays: 0,
    learningStep: 0,
  }
}

export function esNueva(m: Memoria): boolean {
  return m.lastReviewAt === null
}

function aFsrs(m: Memoria, tarjetaId: string): TarjetaFsrs {
  return {
    ...m,
    cardId: tarjetaId,
    dueAt: new Date(m.dueAt),
    lastReviewAt: m.lastReviewAt ? new Date(m.lastReviewAt) : null,
  } as unknown as TarjetaFsrs
}

function deFsrs(c: TarjetaFsrs): Memoria {
  const x = c as unknown as Record<string, unknown>
  const fecha = (v: unknown) => (v instanceof Date ? v.toISOString() : null)
  return {
    stability: x.stability as number,
    difficulty: x.difficulty as number,
    state: x.state as number,
    scheduleStatus: x.scheduleStatus as string,
    dueAt: fecha(x.dueAt)!,
    lastReviewAt: fecha(x.lastReviewAt),
    reps: x.reps as number,
    lapses: x.lapses as number,
    scheduledDays: x.scheduledDays as number,
    learningStep: x.learningStep as number,
  }
}

// Meta de recuerdo que rige hoy para un curso (preguntas 5 y 6).
export function metaDelDia(curso: Curso, dia: string): number {
  if (curso.estado === 'mantenimiento') return META_MANTENIMIENTO
  const base = curso.metaRecuerdo
  const examen = proximoExamen(curso, dia)
  if (!examen || base >= META_ANTES_DE_EXAMEN) return base
  const faltan = diasEntre(dia, examen.fecha)
  if (faltan > DIAS_SUBIDA_ANTES_DE_EXAMEN) return base
  const avance = (DIAS_SUBIDA_ANTES_DE_EXAMEN - faltan) / DIAS_SUBIDA_ANTES_DE_EXAMEN
  return Math.round((base + (META_ANTES_DE_EXAMEN - base) * avance) * 100) / 100
}

// Número fijo a partir de un texto (para repartir sin azar real y que las pruebas sean repetibles).
function numeroDe(texto: string): number {
  let h = 2166136261
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619)
  return h >>> 0
}

function moverA(m: Memoria, dia: string, hoy: string): Memoria {
  return { ...m, dueAt: inicioDelDia(dia).toISOString(), scheduledDays: diasEntre(hoy, dia) }
}

// Reglas propias de la app, después de FSRS (preguntas 5 y 6).
function ajustarPorCurso(m: Memoria, tarjetaId: string, nota: Nota, curso: Curso, ahora: Date): Memoria {
  const hoy = diaDeEstudio(ahora)

  // Pregunta 9: si lo olvidaste, vuelve al día siguiente (FSRS a veces daría varios días
  // cuando ya lo sabías bien). Su memoria sí queda como la calcula FSRS.
  if (nota === 'olvidado') return moverA(m, sumarDias(hoy, 1), hoy)

  if (curso.estado === 'mantenimiento') {
    // Al menos 30 días entre repasos (si lo olvidó, ya volvió mañana arriba).
    if (diasEntre(hoy, diaDeEstudio(new Date(m.dueAt))) < DIAS_MINIMOS_MANTENIMIENTO) {
      return moverA(m, sumarDias(hoy, DIAS_MINIMOS_MANTENIMIENTO), hoy)
    }
    return m
  }

  // Si el próximo repaso cayera el día del examen o después, se adelanta a 1–3 días antes.
  const examen = proximoExamen(curso, hoy)
  if (examen && diasEntre(hoy, examen.fecha) >= 2) {
    const ultimoDiaUtil = sumarDias(examen.fecha, -DIAS_ANTES_DE_EXAMEN_MIN)
    if (diaDeEstudio(new Date(m.dueAt)) > ultimoDiaUtil) {
      const rango = DIAS_ANTES_DE_EXAMEN_MAX - DIAS_ANTES_DE_EXAMEN_MIN + 1
      const k = DIAS_ANTES_DE_EXAMEN_MIN + (numeroDe(`${tarjetaId}:${m.reps}`) % rango)
      const manana = sumarDias(hoy, 1)
      const objetivo = sumarDias(examen.fecha, -k)
      return moverA(m, objetivo > manana ? objetivo : manana, hoy)
    }
  }
  return m
}

// Aplica una nota a una tarjeta y devuelve su nueva memoria.
export async function calificar(m: Memoria, tarjetaId: string, nota: Nota, curso: Curso, ahora: Date): Promise<Memoria> {
  const p = await planificador(metaDelDia(curso, diaDeEstudio(ahora)))
  const { card } = p.review({ card: aFsrs(m, tarjetaId), grade: RATING[nota], now: ahora })
  return ajustarPorCurso(deFsrs(card), tarjetaId, nota, curso, ahora)
}

export type MedidorRecuerdo = (m: Memoria, ahora: Date) => number | null

// Devuelve una función que estima, de 0 a 1, cuánto recuerdas hoy una tarjeta (null si es nueva).
// La curva del olvido no depende de la meta, así que basta un planificador cualquiera.
export async function medidorDeRecuerdo(): Promise<MedidorRecuerdo> {
  const p = await planificador(0.9)
  return (m, ahora) => {
    if (esNueva(m)) return null
    const transcurrido = Math.max(0, p.chrono.difference(new Date(m.lastReviewAt!), ahora))
    return p.model.forgettingCurve(aFsrs(m, '') as never, transcurrido)
  }
}
