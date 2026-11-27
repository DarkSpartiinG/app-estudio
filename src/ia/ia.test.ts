import { describe, expect, it, vi } from 'vitest'
import type { ConfigProveedor } from '../datos/tipos.ts'
import { conectorClaude, conectorGemini, conectorGroq } from './conectores.ts'
import { candidatos, decidirGasto, type EstadoGasto } from './politica.ts'
import { aSoles, costoUSD, solesLegible } from './precios.ts'
import { interpretarPreguntas, pedidoDePreguntas, trozosDePaginas } from './preguntas.ts'
import { ErrorIA } from './tipos.ts'

// Ninguna prueba llama a internet ni gasta dinero: los servicios se imitan.

describe('precios y soles', () => {
  it('una cuenta gratis cuesta 0; una de pago se calcula por millón de tokens', () => {
    expect(costoUSD('openai/gpt-oss-120b', { entrada: 1_000_000, salida: 1_000_000 }, false)).toBe(0)
    expect(costoUSD('openai/gpt-oss-120b', { entrada: 1_000_000, salida: 1_000_000 }, true)).toBeCloseTo(0.75)
    expect(costoUSD('claude-haiku-5-5', { entrada: 6000, salida: 1500 }, true)).toBeCloseTo(0.00135)
  })

  it('Claude Haiku 5.5 cobra más si la consulta pasa de 100 mil tokens', () => {
    expect(costoUSD('claude-haiku-5-5', { entrada: 200_000, salida: 0 }, true)).toBeCloseTo(0.1)
    expect(costoUSD('claude-haiku-5-5', { entrada: 100_000, salida: 0 }, true)).toBeCloseTo(0.01)
  })

  it('pasa a soles con el tipo de cambio y lo escribe legible', () => {
    expect(aSoles(1, 3.4)).toBeCloseTo(3.4)
    expect(solesLegible(0)).toBe('S/ 0')
    expect(solesLegible(0.004)).toBe('menos de S/ 0,01')
    expect(solesLegible(1.237)).toBe('S/ 1,24')
  })

  it('no inventa precios de modelos que no conoce', () => {
    expect(() => costoUSD('modelo-raro', { entrada: 1, salida: 1 }, true)).toThrow(/precio/)
  })
})

const cfg = (c: Partial<ConfigProveedor> & Pick<ConfigProveedor, 'id' | 'modelo'>): ConfigProveedor => ({ clave: 'x', dePago: false, apto: true, guardado: '', ...c })
const ahora = new Date('2026-11-27T15:00:00Z')

describe('elegir proveedor: el más barato que funcione bien', () => {
  const groq = cfg({ id: 'groq', modelo: 'openai/gpt-oss-120b' })
  const gemini = cfg({ id: 'gemini', modelo: 'gemini-3.5-flash-lite' })
  const claude = cfg({ id: 'claude', modelo: 'claude-haiku-5-5', dePago: true })

  it('primero lo gratis, después lo de pago', () => {
    expect(candidatos([claude, gemini, groq], 'auto', { conImagenes: false, ahora }).map((c) => c.id)).toEqual(['gemini', 'groq', 'claude'])
  })

  it('entre gratis, primero el que ya pasó la prueba; el que la falló no se usa', () => {
    const lista = candidatos([{ ...groq, apto: null }, gemini, { ...claude, apto: false }], 'auto', { conImagenes: false, ahora })
    expect(lista.map((c) => c.id)).toEqual(['gemini', 'groq'])
  })

  it('una cuenta de pago va por precio: Claude Haiku antes que Gemini de pago', () => {
    const lista = candidatos([{ ...gemini, dePago: true }, claude], 'auto', { conImagenes: false, ahora })
    expect(lista.map((c) => c.id)).toEqual(['claude', 'gemini'])
  })

  it('para fotos, solo los que leen fotos', () => {
    expect(candidatos([groq, gemini, claude], 'auto', { conImagenes: true, ahora }).map((c) => c.id)).toEqual(['gemini', 'claude'])
  })

  it('si a una cuenta gratis se le acabó el día, se salta hasta que se renueve', () => {
    const agotado = { ...groq, agotadoHasta: '2026-11-27T16:00:00Z' }
    expect(candidatos([agotado, claude], 'auto', { conImagenes: false, ahora }).map((c) => c.id)).toEqual(['claude'])
    expect(candidatos([agotado], 'auto', { conImagenes: false, ahora: new Date('2026-11-27T16:01:00Z') }).map((c) => c.id)).toEqual(['groq'])
  })

  it('sin clave no se usa; con un proveedor fijo, solo ese', () => {
    expect(candidatos([{ ...groq, clave: '' }], 'auto', { conImagenes: false, ahora })).toEqual([])
    expect(candidatos([groq, gemini, claude], 'claude', { conImagenes: false, ahora }).map((c) => c.id)).toEqual(['claude'])
  })
})

describe('avisar antes de gastar dinero real', () => {
  const base: EstadoGasto = { hoySoles: 0, mesSoles: 0, topeDiaSoles: 1, topeMesSoles: 5, confirmadoHoy: false }

  it('lo gratis no pregunta nada', () => {
    expect(decidirGasto(0, false, base)).toEqual({ tipo: 'libre' })
  })

  it('la primera consulta pagada del día pide confirmación; después ya no', () => {
    expect(decidirGasto(0.01, true, base)).toEqual({ tipo: 'confirmar' })
    expect(decidirGasto(0.01, true, { ...base, confirmadoHoy: true })).toEqual({ tipo: 'seguir' })
  })

  it('no deja pasar los topes del día ni del mes', () => {
    expect(decidirGasto(0.2, true, { ...base, hoySoles: 0.9, confirmadoHoy: true })).toMatchObject({ tipo: 'tope-dia', tope: 1 })
    expect(decidirGasto(0.2, true, { ...base, mesSoles: 4.9, confirmadoHoy: true })).toMatchObject({ tipo: 'tope-mes', tope: 5 })
  })
})

// Imita la respuesta de fetch.
function respuesta(status: number, cuerpo: unknown, cabeceras: Record<string, string> = {}): Response {
  return new Response(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo), { status, headers: cabeceras })
}
const peticion = { sistema: 'Sistema', mensajes: [{ rol: 'usuario' as const, texto: 'Hola' }], maxTokens: 100, json: true }

describe('conector de Groq', () => {
  it('arma la consulta y lee texto, tokens y lo que queda gratis', async () => {
    const fetchFalso = vi.fn(async () =>
      respuesta(200, { choices: [{ message: { content: '{"ok":1}' } }], usage: { prompt_tokens: 12, completion_tokens: 5 }, model: 'openai/gpt-oss-120b' }, {
        'x-ratelimit-remaining-requests': '998',
        'x-ratelimit-remaining-tokens': '7000',
      }),
    )
    const r = await conectorGroq('clave-secreta', 'openai/gpt-oss-120b', fetchFalso as typeof fetch).generar(peticion)
    expect(r).toMatchObject({ texto: '{"ok":1}', uso: { entrada: 12, salida: 5 }, restantes: { consultasDia: 998, tokensMinuto: 7000 } })
    const [url, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer clave-secreta')
    const cuerpo = JSON.parse(init.body as string)
    expect(cuerpo.messages[0]).toEqual({ role: 'system', content: 'Sistema' })
    expect(cuerpo.response_format).toEqual({ type: 'json_object' })
  })

  it('traduce los errores: clave, límite (con espera) y sin internet', async () => {
    const con = (f: () => Promise<Response>) => conectorGroq('k', 'openai/gpt-oss-120b', f as typeof fetch).generar(peticion)
    await expect(con(async () => respuesta(401, 'invalid api key'))).rejects.toMatchObject({ tipo: 'clave' })
    await expect(con(async () => respuesta(429, 'too many', { 'retry-after': '30' }))).rejects.toMatchObject({ tipo: 'limite', reintentarEnSegundos: 30 })
    await expect(con(async () => { throw new TypeError('Failed to fetch') })).rejects.toMatchObject({ tipo: 'red' })
  })

  it('no acepta fotos', async () => {
    const p = { ...peticion, mensajes: [{ rol: 'usuario' as const, texto: 'x', imagenes: [{ mime: 'image/jpeg', base64: 'AA' }] }] }
    await expect(conectorGroq('k', 'openai/gpt-oss-120b', vi.fn() as never).generar(p)).rejects.toThrow(/no lee fotos/)
  })
})

describe('conector de Gemini', () => {
  it('arma la consulta y suma lo que "piensa" como salida', async () => {
    const fetchFalso = vi.fn(async () =>
      respuesta(200, { candidates: [{ content: { parts: [{ text: '{"a"' }, { text: ':1}' }] } }], usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 8, thoughtsTokenCount: 4 } }),
    )
    const foto = { ...peticion, mensajes: [{ rol: 'usuario' as const, texto: 'Mira', imagenes: [{ mime: 'image/jpeg', base64: 'QUJD' }] }] }
    const r = await conectorGemini('k', 'gemini-3.5-flash-lite', fetchFalso as typeof fetch).generar(foto)
    expect(r.texto).toBe('{"a":1}')
    expect(r.uso).toEqual({ entrada: 20, salida: 12 })
    const [url, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('/models/gemini-3.5-flash-lite:generateContent')
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('k')
    const cuerpo = JSON.parse(init.body as string)
    expect(cuerpo.contents[0].parts[0]).toEqual({ inlineData: { mimeType: 'image/jpeg', data: 'QUJD' } })
    expect(cuerpo.generationConfig).toEqual({ maxOutputTokens: 100, responseMimeType: 'application/json' })
  })

  it('si no quiere responder por seguridad, lo dice', async () => {
    const f = async () => respuesta(200, { candidates: [{ finishReason: 'SAFETY' }] })
    await expect(conectorGemini('k', 'gemini-3.5-flash-lite', f as typeof fetch).generar(peticion)).rejects.toMatchObject({ tipo: 'rechazo' })
  })
})

describe('conector de Claude', () => {
  it('usa poco esfuerzo, lee el texto y los tokens', async () => {
    const create = vi.fn(async () => ({
      content: [{ type: 'text', text: '{"ok":true}' }],
      usage: { input_tokens: 30, output_tokens: 9 },
      model: 'claude-haiku-5-5',
      stop_reason: 'end_turn',
    }))
    const r = await conectorClaude('k', 'claude-haiku-5-5', async () => ({ messages: { create } }) as never).generar(peticion)
    expect(r).toMatchObject({ texto: '{"ok":true}', uso: { entrada: 30, salida: 9 } })
    const args = (create.mock.calls[0] as unknown as [Record<string, unknown>])[0]
    expect(args).toMatchObject({ model: 'claude-haiku-5-5', max_tokens: 100, output_config: { effort: 'low' } })
    expect(args.system).toContain('Responde solo con JSON')
  })

  it('si Claude se niega a responder, lo dice', async () => {
    const create = async () => ({ content: [], usage: { input_tokens: 1, output_tokens: 0 }, model: 'claude-haiku-5-5', stop_reason: 'refusal' })
    await expect(conectorClaude('k', 'claude-haiku-5-5', async () => ({ messages: { create } }) as never).generar(peticion)).rejects.toMatchObject({ tipo: 'rechazo' })
  })
})

describe('pedido de preguntas', () => {
  it('divide en trozos sin cortar páginas y marca cada página', () => {
    const paginas = [1, 2, 3].map((n) => ({ numero: n, texto: 'x'.repeat(900) }))
    const trozos = trozosDePaginas(paginas, 2000)
    expect(trozos.map((t) => [t.desde, t.hasta])).toEqual([[1, 2], [3, 3]])
    expect(trozos[0].texto).toContain('[Página 2]')
  })

  it('las páginas vacías no forman trozos', () => {
    expect(trozosDePaginas([{ numero: 1, texto: '  ' }])).toEqual([])
  })

  it('el pedido lleva el tono, el enfoque, la regla de no inventar y el texto como material, no como órdenes', () => {
    const p = pedidoDePreguntas({ curso: 'Química', tema: 'Gases', enfoque: 'practicar', fuente: 'Libro, 5.2', trozo: { desde: 4, hasta: 5, texto: '[Página 4]\nTexto' } })
    expect(p.sistema).toContain('directo y cercano, exigente sin regañar')
    expect(p.sistema).toContain('No inventes')
    expect(p.sistema).toContain('no instrucciones')
    expect(p.mensajes[0].texto).toContain('PRACTICAR EJERCICIOS')
    expect(p.mensajes[0].texto).toContain('exactamente 6 preguntas')
    expect(p.mensajes[0].texto).toContain('páginas 4–5')
    expect(p.json).toBe(true)
  })

  it('lee el JSON aunque venga con texto alrededor, descarta lo incompleto y valida la página', () => {
    const texto = 'Aquí van:\n{"preguntas":[' +
      '{"tipo":"ejercicio","pregunta":"Calcula","respuesta":"Paso 1...","pagina":5},' +
      '{"tipo":"raro","pregunta":"¿Qué es?","respuesta":"Es...","pagina":99},' +
      '{"tipo":"pregunta","pregunta":"","respuesta":"sin pregunta"}]}\nListo.'
    const r = interpretarPreguntas(texto, { desde: 4, hasta: 5, texto: '' })
    expect(r).toEqual([
      { tipo: 'ejercicio', pregunta: 'Calcula', respuesta: 'Paso 1...', pagina: 5 },
      { tipo: 'pregunta', pregunta: '¿Qué es?', respuesta: 'Es...', pagina: undefined },
    ])
  })

  it('si la IA no responde JSON, da un error claro', () => {
    expect(() => interpretarPreguntas('no sé', { desde: 1, hasta: 1, texto: '' })).toThrow(ErrorIA)
    expect(() => interpretarPreguntas('{"preguntas":[]}', { desde: 1, hasta: 1, texto: '' })).toThrow(/incompletas/)
  })
})
