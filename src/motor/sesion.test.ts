import { beforeAll, describe, expect, it } from 'vitest'
import type { Curso, Tarjeta } from '../datos/tipos.ts'
import { calificar, medidorDeRecuerdo, memoriaNueva, type MedidorRecuerdo } from './memoria.ts'
import { avanzar, iniciarSesion, pasoActual, tarjetasParaEstudiarTema, terminada } from './sesion.ts'

const lima = (s: string) => new Date(`${s}-05:00`)
const HOY = lima('2026-11-27T10:00:00')
const curso = { id: 'c', nombre: 'C', ciclo: '', tipos: ['teoria'], dificultad: 3, horasSemana: 3, metaRecuerdo: 0.9, examenes: [], estado: 'activo', creado: '', actualizado: '' } as Curso

let recuerdoDe: MedidorRecuerdo
beforeAll(async () => {
  recuerdoDe = await medidorDeRecuerdo()
})

describe('sesión simple', () => {
  it('va una por una y termina', () => {
    let s = iniciarSesion(['a', 'b'])
    expect(pasoActual(s)).toEqual({ tarjetaId: 'a', practica: false })
    s = avanzar(s, 'bien')
    expect(pasoActual(s)).toEqual({ tarjetaId: 'b', practica: false })
    s = avanzar(s, 'facil')
    expect(terminada(s)).toBe(true)
    expect(s.calificadas).toEqual([{ tarjetaId: 'a', nota: 'bien' }, { tarjetaId: 'b', nota: 'facil' }])
  })

  it('si la olvidas, vuelve una sola vez al final como práctica, sin pedir nota', () => {
    let s = iniciarSesion(['a', 'b'])
    s = avanzar(s, 'olvidado')
    s = avanzar(s, 'bien') // b
    expect(pasoActual(s)).toEqual({ tarjetaId: 'a', practica: true })
    s = avanzar(s) // práctica: no lleva nota
    expect(terminada(s)).toBe(true)
    expect(s.calificadas).toHaveLength(2) // la práctica no se califica de nuevo
    expect(s.practicadas).toEqual(['a'])
  })

  it('un paso normal exige nota', () => {
    expect(() => avanzar(iniciarSesion(['a']))).toThrow(/nota/)
  })

  it('no repite ids duplicados', () => {
    expect(iniciarSesion(['a', 'a', 'b']).pendientes).toEqual(['a', 'b'])
  })
})

describe('qué estudiar en un tema', () => {
  const t = (id: string, memoria: Tarjeta['memoria'], creado = ''): Tarjeta =>
    ({ id, cursoId: 'c', temaId: 'x', tipo: 'pregunta', pregunta: id, respuesta: '', origen: 'manual', memoria, creado })

  it('primero lo vencido (lo más débil antes), después las nuevas en orden; lo que no toca, no entra', async () => {
    const vieja = await calificar(memoriaNueva(lima('2026-10-01T10:00:00')), 'v1', 'bien', curso, lima('2026-10-01T10:00:00'))
    const reciente = await calificar(memoriaNueva(lima('2026-11-15T10:00:00')), 'v2', 'bien', curso, lima('2026-11-15T10:00:00'))
    const alDia = await calificar(memoriaNueva(HOY), 'ok', 'facil', curso, HOY)
    const lista = [
      t('n2', memoriaNueva(HOY), '2026-11-27T02'),
      t('v2', reciente),
      t('ok', alDia),
      t('n1', memoriaNueva(HOY), '2026-11-27T01'),
      t('v1', vieja),
    ]
    expect(tarjetasParaEstudiarTema(lista, HOY, recuerdoDe).map((x) => x.id)).toEqual(['v1', 'v2', 'n1', 'n2'])
  })
})
