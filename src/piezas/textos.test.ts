import { expect, it } from 'vitest'
import { contar, minutos, unosMinutos } from './textos.ts'

it('singular y plural', () => {
  expect(unosMinutos(1)).toBe('cerca de 1 minuto')
  expect(unosMinutos(8)).toBe('unos 8 minutos')
  expect([0, 1, 2].map(minutos)).toEqual(['0 minutos', '1 minuto', '2 minutos'])
  expect(contar(1, 'repaso', 'repasos')).toBe('1 repaso')
})
