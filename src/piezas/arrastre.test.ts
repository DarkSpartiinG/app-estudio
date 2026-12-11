import { describe, expect, it } from 'vitest'
import { conMovido, corrimiento, posicionDestino } from './arrastre.ts'

describe('ordenar arrastrando', () => {
  const alturas = [50, 50, 80, 50]

  it('cambia de lugar al pasar el centro de otra fila, y no se sale de la lista', () => {
    expect(posicionDestino(alturas, 0, 0)).toBe(0)
    expect(posicionDestino(alturas, 0, 49)).toBe(0)
    expect(posicionDestino(alturas, 0, 51)).toBe(1)
    expect(posicionDestino(alturas, 0, 116)).toBe(2) // la fila alta tiene su centro más abajo
    expect(posicionDestino(alturas, 0, 5000)).toBe(3)
    expect(posicionDestino(alturas, 3, -66)).toBe(2)
    expect(posicionDestino(alturas, 3, -5000)).toBe(0)
  })

  it('las filas del medio hacen sitio y las demás no se mueven', () => {
    expect([0, 1, 2, 3].map((i) => corrimiento(i, 0, 2, 50))).toEqual([0, -50, -50, 0])
    expect([0, 1, 2, 3].map((i) => corrimiento(i, 3, 1, 50))).toEqual([0, 50, 50, 0])
  })

  it('deja el elemento en la posición de destino', () => {
    expect(conMovido(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(conMovido(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c'])
  })
})
