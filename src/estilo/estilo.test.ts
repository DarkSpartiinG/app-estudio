import { describe, expect, it } from 'vitest'
import tokens from './tokens.css?raw'
import clases from '../index.css?raw'
import html from '../../index.html?raw'
import vite from '../../vite.config.ts?raw'

// Que se lea bien (sol, brillo bajo) y que el estilo siga en un solo lugar.

type Color = [number, number, number, number]
const bloque = tokens.slice(0, tokens.indexOf('/* ---- Lo que no depende'))
const valor = (nombre: string) => {
  const m = bloque.match(new RegExp(`--${nombre}:\\s*([^;]+);`))
  if (!m) throw new Error(`Falta --${nombre}`)
  return m[1].trim()
}
function color(nombre: string): Color {
  const v = valor(nombre)
  if (v.startsWith('#')) return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)).concat(1) as Color
  return v.match(/[\d.]+/g)!.map(Number) as Color
}
const sobre = (a: Color, b: Color): Color => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1) as Color
const luz = (c: Color) => {
  const [r, g, b] = c.slice(0, 3).map((x) => (x / 255 <= 0.03928 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contraste = (a: Color, b: Color) => (Math.max(luz(a), luz(b)) + 0.05) / (Math.min(luz(a), luz(b)) + 0.05)

const fondo = color('fondo')
const tarjeta = sobre(color('superficie'), fondo)
// Lo peor que puede pasar por detrás de la barra: una diapositiva blanca con el brillo ya bajado.
const brilloMiniatura = Number(valor('filtro-miniatura').match(/[\d.]+/)![0])
const diapositiva: Color = [255 * brilloMiniatura, 255 * brilloMiniatura, 255 * brilloMiniatura, 1]
const barra = sobre(color('glass'), diapositiva)

// La zona más iluminada: la parte clara del cristal justo encima de cada luz del fondo, y donde se juntan dos.
const iluminado = (...luces: string[]) => sobre(color('cristal-claro'), luces.reduce((f, l) => sobre(color(l), f), fondo))

describe('contraste (mínimo 4,5 para leer)', () => {
  const superficies: [string, Color][] = [
    ['fondo', fondo],
    ['tarjeta', tarjeta],
    ['tarjeta dentro de otra', sobre(color('superficie'), tarjeta)],
    ['cristal sobre la luz roja', iluminado('luz-roja')],
    ['cristal sobre la luz azul', iluminado('luz-azul')],
    ['cristal donde se juntan las luces de abajo', iluminado('luz-azul-baja', 'luz-roja-baja')],
    ['superficie sólida', color('superficie-solida')],
    ['ventana sobre el velo', sobre(color('glass'), tarjeta)],
  ]
  it.each(superficies)('textos sobre %s', (_, s) => {
    for (const t of ['texto', 'tenue', 'acento-texto', 'exito', 'aviso', 'error']) expect(contraste(color(t), s), t).toBeGreaterThanOrEqual(4.5)
  })
  it('letra del botón principal', () => expect(contraste(color('acento-sobre'), color('acento')), 'parte clara del botón').toBeGreaterThanOrEqual(4.5))
  it.each(['exito', 'aviso', 'error'])('etiqueta de color: %s', (t) => {
    expect(contraste(color(t), sobre(color(`${t}-suave`), tarjeta))).toBeGreaterThanOrEqual(4.5)
  })
  it('barra de abajo con una diapositiva blanca detrás', () => {
    expect(contraste(color('tenue'), barra)).toBeGreaterThanOrEqual(4.5)
    expect(contraste(color('texto'), sobre(color('acento-suave'), barra))).toBeGreaterThanOrEqual(4.5)
    expect(contraste(color('acento-linea'), sobre(color('acento-suave'), barra))).toBeGreaterThanOrEqual(3) // ícono
  })
  it('íconos y círculos sobre las luces (mínimo 3)', () => {
    for (const l of ['luz-roja', 'luz-azul']) expect(contraste(color('acento-linea'), iluminado(l)), l).toBeGreaterThanOrEqual(3)
  })
  it('bordes de campos (mínimo 3)', () => expect(contraste(sobre(color('borde-campo'), tarjeta), fondo)).toBeGreaterThanOrEqual(3))
})

describe('el estilo está en un solo lugar', () => {
  const COLOR = /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(/i
  it('index.css no tiene colores sueltos y todas sus variables existen', () => {
    expect(clases.match(COLOR)).toBeNull()
    const definidas = new Set([...tokens.matchAll(/(--[a-z0-9-]+):/g)].map((m) => m[1]))
    definidas.add('--proporcion') // la pone la pantalla de diapositivas
    expect([...clases.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]).filter((v) => !definidas.has(v))).toEqual([])
  })
  it('cada clase de las piezas de estado tiene su estilo', () => {
    for (const c of ['etiqueta', 'etiqueta-ia', 'etiqueta-practica', 'etiqueta-claro', 'etiqueta-verde', 'etiqueta-ambar', 'circulo', 'circulo-avance', 'suavizada', 'icono']) expect(clases, c).toContain(`.${c}`)
  })
  it('las pantallas no tienen colores', () => {
    const pantallas = import.meta.glob<string>('../**/*.tsx', { query: '?raw', import: 'default', eager: true })
    expect(Object.keys(pantallas).length).toBeGreaterThan(20)
    expect(Object.entries(pantallas).filter(([, s]) => COLOR.test(s)).map(([f]) => f)).toEqual([])
  })
  it('la barra del celular y el arranque usan el mismo fondo', () => {
    expect(html).toContain(`name="theme-color" content="${valor('fondo')}"`)
    expect(vite).toContain(`background_color: '${valor('fondo')}'`)
    expect(vite).toContain(`theme_color: '${valor('fondo')}'`)
  })
  it('el filtro de las páginas solo baja el brillo: nunca invierte colores', () => {
    for (const f of ['filtro-miniatura', 'filtro-pagina']) expect(valor(f)).toMatch(/^brightness\(0\.\d+\)$/)
  })
})
