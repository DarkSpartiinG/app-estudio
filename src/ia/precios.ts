import type { IdProveedor, UsoIA } from './tipos.ts'

// Modelos que ofrece la app y su precio de pago, en dólares por millón de tokens.
// Fuentes oficiales revisadas el 27 de noviembre de 2026 (ver PLAN.md, hito 4.5).
// Si cambian, se actualiza aquí y en PLAN.md.
export const FECHA_PRECIOS = '2026-11-27'

export type InfoModelo = {
  proveedor: IdProveedor
  id: string
  nombre: string
  entrada: number // US$ por millón de tokens
  salida: number
  // Algunos modelos cobran más si la consulta es muy larga (Claude Haiku 5.5: más de 100 mil tokens).
  largo?: { desdeTokens: number; entrada: number; salida: number }
  imagenes: boolean
  tieneCapaGratis: boolean
}

export const MODELOS: InfoModelo[] = [
  { proveedor: 'groq', id: 'openai/gpt-oss-120b', nombre: 'GPT-OSS 120B', entrada: 0.15, salida: 0.6, imagenes: false, tieneCapaGratis: true },
  { proveedor: 'groq', id: 'openai/gpt-oss-20b', nombre: 'GPT-OSS 20B (más liviano)', entrada: 0.075, salida: 0.3, imagenes: false, tieneCapaGratis: true },
  { proveedor: 'gemini', id: 'gemini-3.5-flash-lite', nombre: 'Gemini 3.5 Flash-Lite', entrada: 0.3, salida: 2.5, imagenes: true, tieneCapaGratis: true },
  {
    proveedor: 'claude',
    id: 'claude-haiku-5-5',
    nombre: 'Claude Haiku 5.5',
    entrada: 0.1,
    salida: 0.5,
    largo: { desdeTokens: 100_000, entrada: 0.5, salida: 2.5 },
    imagenes: true,
    tieneCapaGratis: false,
  },
]

export const MODELO_POR_DEFECTO: Record<IdProveedor, string> = {
  groq: 'openai/gpt-oss-120b',
  gemini: 'gemini-3.5-flash-lite',
  claude: 'claude-haiku-5-5',
}

export function infoModelo(id: string): InfoModelo | undefined {
  return MODELOS.find((m) => m.id === id)
}

// Costo en dólares de una consulta. Con una cuenta gratis, cuesta 0.
export function costoUSD(modelo: string, uso: UsoIA, dePago: boolean): number {
  if (!dePago) return 0
  const m = infoModelo(modelo)
  if (!m) throw new Error(`No hay precio para el modelo ${modelo}.`)
  const tarifa = m.largo && uso.entrada > m.largo.desdeTokens ? m.largo : m
  return (uso.entrada * tarifa.entrada + uso.salida * tarifa.salida) / 1_000_000
}

export const TIPO_DE_CAMBIO_POR_DEFECTO = 3.4

export function aSoles(usd: number, tipoDeCambio: number): number {
  return usd * tipoDeCambio
}

export function solesLegible(soles: number): string {
  if (soles === 0) return 'S/ 0'
  if (soles < 0.01) return 'menos de S/ 0,01'
  return `S/ ${soles.toFixed(2).replace('.', ',')}`
}

// Tokens de una imagen según la fórmula de Anthropic: ancho × alto / 750.
// Sin medidas, se supone una imagen grande (unos 1600 tokens).
export const TOKENS_IMAGEN_SIN_MEDIDAS = 1600
export function tokensDeImagen(ancho?: number, alto?: number): number {
  if (!ancho || !alto) return TOKENS_IMAGEN_SIN_MEDIDAS
  return Math.ceil((ancho * alto) / 750)
}

// Tokens aproximados de un texto (en español, unas 3,5 letras por token). Solo para estimar antes.
export function estimarTokens(texto: string): number {
  return Math.ceil(texto.length / 3.5)
}
