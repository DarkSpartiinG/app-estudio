import { diasEntre, proximoExamen } from '../datos/fechas.ts'
import type { Curso, Tarjeta } from '../datos/tipos.ts'
import { diaDeEstudio, sumarDias } from './dia.ts'
import { esNueva, type MedidorRecuerdo } from './memoria.ts'
import { DIAS_PARA_ATRASO, DIAS_PARA_REPARTIR, FRACCION_TOPE_CON_ATRASO, MINUTOS_POR_TIPO } from './reglas.ts'

export type EntradaCola = {
  tarjeta: Tarjeta
  recuerdo: number // 0 a 1
  minutos: number
}

export type ColaDelDia = {
  dia: string
  hoy: EntradaCola[] // lo que toca hoy, del más débil al más fuerte, sin pasar del tope
  minutosHoy: number
  tope: number // minutos que se usaron como tope hoy (la mitad si hay atraso)
  aplazar: { tarjetaId: string; hasta: string }[] // lo que no entró, repartido en los días siguientes
  atraso: boolean
  diasSinEstudiar: number | null // días completos sin estudiar antes de hoy (null si nunca estudió)
}

export type DatosCola = {
  tarjetas: Tarjeta[]
  cursos: Curso[]
  ahora: Date
  topeMinutos: number
  ultimoDiaEstudio: string | null // último día de estudio con algún intento
  recuerdoDe: MedidorRecuerdo
}

const diaQueToca = (t: Tarjeta) => diaDeEstudio(new Date(t.memoria.dueAt))

// Arma la cola de repaso del día, mezclando todos los cursos (activos y en mantenimiento).
// No cambia la memoria de nada: solo dice qué toca hoy y qué se mueve a otros días.
export function armarCola(d: DatosCola): ColaDelDia {
  const dia = diaDeEstudio(d.ahora)
  const cursos = new Map(d.cursos.map((c) => [c.id, c]))
  // Las preguntas de la IA "por revisar" no entran al repaso hasta que Miky las apruebe.
  const tarjetas = d.tarjetas.filter((t) => cursos.has(t.cursoId) && !esNueva(t.memoria) && t.revision !== 'pendiente')

  // Atraso (preguntas 1 y 2).
  const diasSinEstudiar = d.ultimoDiaEstudio ? Math.max(0, diasEntre(d.ultimoDiaEstudio, dia) - 1) : null
  const atraso = diasSinEstudiar !== null && diasSinEstudiar >= DIAS_PARA_ATRASO
  const tope = atraso ? Math.floor(d.topeMinutos * FRACCION_TOPE_CON_ATRASO) : d.topeMinutos

  const vencidas: EntradaCola[] = tarjetas
    .filter((t) => diaQueToca(t) <= dia && (!t.aplazadaHasta || t.aplazadaHasta <= dia))
    .map((t) => ({ tarjeta: t, recuerdo: d.recuerdoDe(t.memoria, d.ahora) ?? 0, minutos: MINUTOS_POR_TIPO[t.tipo] }))

  // Pregunta 4: primero lo que menos recuerdas; si empatan, el curso con examen más cercano.
  const diasAlExamen = (t: Tarjeta) => {
    const curso = cursos.get(t.cursoId)!
    const ex = curso.estado === 'activo' ? proximoExamen(curso, dia) : undefined
    return ex ? diasEntre(dia, ex.fecha) : Number.POSITIVE_INFINITY
  }
  vencidas.sort(
    (a, b) =>
      Math.round(a.recuerdo * 100) - Math.round(b.recuerdo * 100) ||
      diasAlExamen(a.tarjeta) - diasAlExamen(b.tarjeta) ||
      a.tarjeta.id.localeCompare(b.tarjeta.id),
  )

  // Se llena hasta el tope, en orden. Si lo primero ya no entra, igual se hace una cosa.
  const hoy: EntradaCola[] = []
  let minutosHoy = 0
  let i = 0
  for (; i < vencidas.length; i++) {
    const e = vencidas[i]
    if (minutosHoy + e.minutos > tope && hoy.length > 0) break
    hoy.push(e)
    minutosHoy += e.minutos
  }
  const resto = vencidas.slice(i)

  // Lo que no entra se reparte en los días siguientes, sin pasar del tope normal de cada día.
  const carga = new Map<string, number>()
  for (let k = 1; k <= DIAS_PARA_REPARTIR; k++) carga.set(sumarDias(dia, k), 0)
  for (const t of tarjetas) {
    const cuando = t.aplazadaHasta && t.aplazadaHasta > dia ? t.aplazadaHasta : diaQueToca(t)
    if (carga.has(cuando)) carga.set(cuando, carga.get(cuando)! + MINUTOS_POR_TIPO[t.tipo])
  }
  const aplazar = resto.map((e) => {
    const dias = [...carga.keys()]
    const hasta =
      dias.find((x) => carga.get(x)! + e.minutos <= d.topeMinutos) ??
      dias.reduce((menor, x) => (carga.get(x)! < carga.get(menor)! ? x : menor))
    carga.set(hasta, carga.get(hasta)! + e.minutos)
    return { tarjetaId: e.tarjeta.id, hasta }
  })

  return { dia, hoy, minutosHoy, tope, aplazar, atraso, diasSinEstudiar }
}

// Pregunta 9: si fallas en la sesión, la tarjeta vuelve UNA vez al final de esa misma sesión.
// Esa segunda vuelta es solo práctica: no cambia la memoria (ya se calificó como "olvidado").
export function repetirAlFinal(pendientes: string[], tarjetaId: string, yaRepetidas: ReadonlySet<string>): string[] {
  if (yaRepetidas.has(tarjetaId) || pendientes.includes(tarjetaId)) return pendientes
  return [...pendientes, tarjetaId]
}
