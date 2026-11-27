import type { Curso, Examen } from './tipos.ts'

// Las fechas de examen se guardan como texto AAAA-MM-DD, en la hora local.

export function hoyISO(ahora = new Date()): string {
  const a = ahora.getFullYear()
  const m = String(ahora.getMonth() + 1).padStart(2, '0')
  const d = String(ahora.getDate()).padStart(2, '0')
  return `${a}-${m}-${d}`
}

function aDia(iso: string): number {
  const [a, m, d] = iso.split('-').map(Number)
  return Date.UTC(a, m - 1, d) / 86_400_000
}

// Días que faltan de "desde" a "hasta" (negativo si ya pasó).
export function diasEntre(desde: string, hasta: string): number {
  return Math.round(aDia(hasta) - aDia(desde))
}

// El examen más cercano que todavía no pasó (el de hoy cuenta).
export function proximoExamen(curso: Curso, hoy = hoyISO()): Examen | undefined {
  return curso.examenes
    .filter((e) => e.fecha >= hoy)
    .sort((a, b) => a.fecha.localeCompare(b.fecha))[0]
}

// Verdadero si el curso tiene exámenes y todos ya pasaron.
export function examenesTerminados(curso: Curso, hoy = hoyISO()): boolean {
  return curso.examenes.length > 0 && curso.examenes.every((e) => e.fecha < hoy)
}

export function textoDias(dias: number): string {
  if (dias === 0) return 'hoy'
  if (dias === 1) return 'mañana'
  if (dias > 1) return `en ${dias} días`
  if (dias === -1) return 'fue ayer'
  return `hace ${-dias} días`
}

// Acepta una fecha sola (AAAA-MM-DD) o una fecha con hora (ISO, guardada en hora universal).
// La fecha con hora se pasa a la hora local: un respaldo hecho a las 8 p. m. en Lima
// es del mismo día, aunque en hora universal ya sea el día siguiente.
export function fechaLegible(iso: string): string {
  const formato: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }
  if (iso.length > 10) return new Date(iso).toLocaleDateString('es-PE', formato)
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(a, m - 1, d).toLocaleDateString('es-PE', formato)
}

// Ordena: primero el examen más cercano; los cursos sin examen próximo, al final por nombre.
export function ordenarPorExamen(cursos: Curso[], hoy = hoyISO()): Curso[] {
  return [...cursos].sort((a, b) => {
    const ea = proximoExamen(a, hoy)?.fecha
    const eb = proximoExamen(b, hoy)?.fecha
    if (ea && eb && ea !== eb) return ea.localeCompare(eb)
    if (ea && !eb) return -1
    if (!ea && eb) return 1
    return a.nombre.localeCompare(b.nombre, 'es')
  })
}
