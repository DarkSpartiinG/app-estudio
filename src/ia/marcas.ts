import type { Tarjeta } from '../datos/tipos.ts'

// Marcas de lo que añadió la IA y no está en las fuentes de Miky (hito 5b). Sin base de datos ni red.
// La IA encierra lo suyo entre [IA] y [/IA]; además, la app revisa cada número por su cuenta,
// porque la IA puede olvidarse de marcar.

export const ABRE_IA = '[IA]'
export const CIERRA_IA = '[/IA]'

export type Segmento = { texto: string; ia: boolean }

// Divide un texto en partes normales y partes añadidas por la IA. Una marca sin cerrar llega hasta el final.
export function segmentosIA(texto: string): Segmento[] {
  const segmentos: Segmento[] = []
  let resto = texto
  while (resto) {
    const i = resto.indexOf(ABRE_IA)
    if (i < 0) {
      segmentos.push({ texto: resto, ia: false })
      break
    }
    if (i > 0) segmentos.push({ texto: resto.slice(0, i), ia: false })
    const despues = resto.slice(i + ABRE_IA.length)
    const j = despues.indexOf(CIERRA_IA)
    segmentos.push({ texto: j < 0 ? despues : despues.slice(0, j), ia: true })
    resto = j < 0 ? '' : despues.slice(j + CIERRA_IA.length)
  }
  return segmentos.filter((s) => s.texto.trim().length > 0)
}

export const tieneMarcasIA = (texto: string) => texto.includes(ABRE_IA)

// Texto sin las marcas (por ejemplo, para compararlo o leerlo en voz alta).
export const sinMarcas = (texto: string) => texto.split(ABRE_IA).join('').split(CIERRA_IA).join('')

// Números del texto, escritos de forma comparable: "1,225" y "1.225" son lo mismo.
const NUMERO = /(?<![\p{L}\d])(\d+(?:[.,]\d+)?)/gu
const normalizar = (n: string) => String(Number(n.replace(',', '.')))

function numeros(texto: string): { original: string; valor: string; antes: string }[] {
  return [...texto.matchAll(NUMERO)].map((m) => ({ original: m[1], valor: normalizar(m[1]), antes: texto.slice(Math.max(0, m.index - 10), m.index) }))
}

// Números de la pregunta o la respuesta que no aparecen en el texto de las fuentes que se le dio a la IA.
// No cuenta los números chicos (0 a 10: "el doble", "3 veces", exponentes) ni las citas de páginas.
// Puede avisar de más (un resultado calculado por la IA no está en las fuentes), nunca de menos.
export function datosFueraDeFuentes(texto: string, fuentes: string): string[] {
  const conocidos = new Set(numeros(fuentes).map((n) => n.valor))
  const fuera = new Map<string, string>()
  for (const n of numeros(texto)) {
    if (Number(n.valor) <= 10 && Number.isInteger(Number(n.valor))) continue
    if (/(p[áa]gina|p[áa]gs?|pp?)\.?\s*$/i.test(n.antes)) continue
    if (!conocidos.has(n.valor) && !fuera.has(n.valor)) fuera.set(n.valor, n.original)
  }
  return [...fuera.values()].slice(0, 8)
}

// Si la pregunta tiene algo añadido por la IA (marcas en el texto o el registro de lo añadido).
export function tieneAgregadoIA(t: Pick<Tarjeta, 'pregunta' | 'respuesta' | 'agregadoIA'>): boolean {
  return !!t.agregadoIA || tieneMarcasIA(t.pregunta) || tieneMarcasIA(t.respuesta)
}
