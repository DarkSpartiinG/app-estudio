import { describe, expect, it } from 'vitest'
import { diasEntre, examenesTerminados, hoyISO, ordenarPorExamen, proximoExamen, textoDias } from './fechas.ts'
import type { Curso } from './tipos.ts'

function curso(nombre: string, fechas: string[]): Curso {
  return {
    id: nombre,
    nombre,
    ciclo: '',
    tipos: ['teoria'],
    dificultad: 3,
    horasSemana: 3,
    metaRecuerdo: 0.9,
    examenes: fechas.map((fecha, i) => ({ id: String(i), nombre: `Examen ${i}`, fecha })),
    estado: 'activo',
    creado: '',
    actualizado: '',
  }
}

const hoy = '2026-11-27'

describe('fechas', () => {
  it('cuenta días aunque cruce de mes y de año', () => {
    expect(diasEntre(hoy, '2026-12-01')).toBe(4)
    expect(diasEntre(hoy, '2027-01-01')).toBe(35)
    expect(diasEntre(hoy, '2026-11-26')).toBe(-1)
  })

  it('usa la fecha local', () => {
    expect(hoyISO(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05')
  })

  it('el próximo examen es el más cercano que no pasó (hoy cuenta)', () => {
    const c = curso('A', ['2027-01-20', '2026-11-20', '2026-12-10'])
    expect(proximoExamen(c, hoy)?.fecha).toBe('2026-12-10')
    expect(proximoExamen(curso('B', [hoy]), hoy)?.fecha).toBe(hoy)
    expect(proximoExamen(curso('C', ['2026-01-01']), hoy)).toBeUndefined()
  })

  it('sabe cuándo pasaron todos los exámenes', () => {
    expect(examenesTerminados(curso('A', ['2026-11-20', '2026-11-26']), hoy)).toBe(true)
    expect(examenesTerminados(curso('B', ['2026-11-20', hoy]), hoy)).toBe(false)
    expect(examenesTerminados(curso('C', []), hoy)).toBe(false)
  })

  it('ordena por examen más cercano y deja al final los que no tienen', () => {
    const lista = [curso('Sin examen', []), curso('Lejano', ['2027-02-01']), curso('Cercano', ['2026-12-01']), curso('Ábaco', [])]
    expect(ordenarPorExamen(lista, hoy).map((c) => c.nombre)).toEqual(['Cercano', 'Lejano', 'Ábaco', 'Sin examen'])
  })

  it('escribe los días en palabras', () => {
    expect([0, 1, 5, -1, -3].map(textoDias)).toEqual(['hoy', 'mañana', 'en 5 días', 'fue ayer', 'hace 3 días'])
  })
})
