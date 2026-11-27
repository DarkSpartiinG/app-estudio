import type { Curso, Tarjeta } from '../datos/tipos.ts'
import { diaDeEstudio } from './dia.ts'
import { esNueva, metaDelDia, type MedidorRecuerdo } from './memoria.ts'
import { DIAS_PARA_DOMINADO } from './reglas.ts'

export type EstadoTema = 'nuevo' | 'en-repaso' | 'dominado' | 'se-enfria'

export const NOMBRES_ESTADO: Record<EstadoTema, string> = {
  nuevo: 'Nuevo',
  'en-repaso': 'En repaso',
  dominado: 'Dominado',
  'se-enfria': 'Se enfría',
}

export type Avance = {
  estado: EstadoTema
  porcentaje: number | null // cuánto recuerdas hoy, en promedio (0 a 100); null si es nuevo
}

// Pregunta 12. El porcentaje es el promedio de cuánto recuerdas HOY cada tarjeta.
// Una tarjeta que nunca repasaste cuenta como 0: todavía no la sabes.
// Las preguntas de la IA "por revisar" todavía no cuentan.
export function avance(todas: Tarjeta[], curso: Curso, ahora: Date, recuerdoDe: MedidorRecuerdo): Avance {
  const tarjetas = todas.filter((t) => t.revision !== 'pendiente')
  const repasadas = tarjetas.filter((t) => !esNueva(t.memoria))
  if (repasadas.length === 0) return { estado: 'nuevo', porcentaje: null }

  const suma = repasadas.reduce((s, t) => s + (recuerdoDe(t.memoria, ahora) ?? 0), 0)
  const porcentaje = Math.round((suma / tarjetas.length) * 100)
  const dia = diaDeEstudio(ahora)

  // Se enfría: a algo ya le tocaba repaso y no se hizo, así que lo recuerdas menos que tu meta.
  if (repasadas.some((t) => diaDeEstudio(new Date(t.memoria.dueAt)) < dia)) return { estado: 'se-enfria', porcentaje }

  const meta = metaDelDia(curso, dia) * 100
  const todoLejos = repasadas.every((t) => t.memoria.scheduledDays >= DIAS_PARA_DOMINADO)
  if (repasadas.length === tarjetas.length && porcentaje >= meta && todoLejos) return { estado: 'dominado', porcentaje }

  return { estado: 'en-repaso', porcentaje }
}
