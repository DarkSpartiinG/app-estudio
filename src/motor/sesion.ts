import type { Nota, Tarjeta } from '../datos/tipos.ts'
import { repetirAlFinal } from './cola.ts'
import { diaDeEstudio } from './dia.ts'
import { esNueva, type MedidorRecuerdo } from './memoria.ts'

// Sesión simple (hito 4a): una pregunta tras otra; te calificas tú al ver la respuesta.
// Si la olvidas, vuelve UNA vez al final como práctica (no cambia su memoria).

export type Sesion = {
  pendientes: string[] // ids de tarjetas, en orden
  repetidas: string[] // las que ya se mandaron al final una vez
  calificadas: { tarjetaId: string; nota: Nota }[]
  practicadas: string[]
}

export function iniciarSesion(ids: string[]): Sesion {
  return { pendientes: [...new Set(ids)], repetidas: [], calificadas: [], practicadas: [] }
}

export type Paso = { tarjetaId: string; practica: boolean }

export function pasoActual(s: Sesion): Paso | undefined {
  const tarjetaId = s.pendientes[0]
  if (!tarjetaId) return undefined
  return { tarjetaId, practica: s.calificadas.some((c) => c.tarjetaId === tarjetaId) }
}

// Avanza al siguiente paso. En un paso normal hace falta la nota; en uno de práctica, no.
export function avanzar(s: Sesion, nota?: Nota): Sesion {
  const paso = pasoActual(s)
  if (!paso) return s
  const resto = s.pendientes.slice(1)
  if (paso.practica) return { ...s, pendientes: resto, practicadas: [...s.practicadas, paso.tarjetaId] }
  if (!nota) throw new Error('Falta la nota de esta pregunta.')
  const calificadas = [...s.calificadas, { tarjetaId: paso.tarjetaId, nota }]
  if (nota !== 'olvidado') return { ...s, pendientes: resto, calificadas }
  return {
    ...s,
    pendientes: repetirAlFinal(resto, paso.tarjetaId, new Set(s.repetidas)),
    repetidas: [...s.repetidas, paso.tarjetaId],
    calificadas,
  }
}

export function terminada(s: Sesion): boolean {
  return s.pendientes.length === 0
}

// Qué estudiar al entrar a un tema: primero lo que ya le tocaba repaso (lo más débil primero),
// después las preguntas nuevas en el orden en que las escribiste.
export function tarjetasParaEstudiarTema(todas: Tarjeta[], ahora: Date, recuerdoDe: MedidorRecuerdo): Tarjeta[] {
  const dia = diaDeEstudio(ahora)
  const tarjetas = todas.filter((t) => t.revision !== 'pendiente') // las "por revisar" esperan
  const vencidas = tarjetas
    .filter((t) => !esNueva(t.memoria) && diaDeEstudio(new Date(t.memoria.dueAt)) <= dia)
    .sort((a, b) => (recuerdoDe(a.memoria, ahora) ?? 0) - (recuerdoDe(b.memoria, ahora) ?? 0) || a.id.localeCompare(b.id))
  const nuevas = tarjetas.filter((t) => esNueva(t.memoria)).sort((a, b) => a.creado.localeCompare(b.creado) || a.id.localeCompare(b.id))
  return [...vencidas, ...nuevas]
}
