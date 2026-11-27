import { hoyISO } from '../datos/fechas.ts'
import { HORA_INICIO_DEL_DIA } from './reglas.ts'

// El "día de estudio" empieza a las 4 a. m. en hora local: el martes a la 1 a. m. todavía es lunes.

export function diaDeEstudio(momento: Date): string {
  return hoyISO(new Date(momento.getTime() - HORA_INICIO_DEL_DIA * 3_600_000))
}

// Momento en que empieza un día de estudio (AAAA-MM-DD a las 4 a. m., hora local).
export function inicioDelDia(dia: string): Date {
  const [a, m, d] = dia.split('-').map(Number)
  return new Date(a, m - 1, d, HORA_INICIO_DEL_DIA, 0, 0, 0)
}

export function sumarDias(dia: string, n: number): string {
  const [a, m, d] = dia.split('-').map(Number)
  return hoyISO(new Date(a, m - 1, d + n, 12))
}
