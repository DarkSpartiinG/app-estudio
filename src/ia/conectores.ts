import type Anthropic from '@anthropic-ai/sdk'
import { conTiempoLimite, ErrorIA, textoDeError, type ConectorIA, type IdProveedor, type PeticionIA, type RespuestaIA } from './tipos.ts'

// Conectores de cada proveedor. Todos devuelven lo mismo (texto + tokens usados) y traducen
// los errores a un ErrorIA con un motivo claro.
// La clave la escribe Miky en Ajustes y se guarda solo en su dispositivo (no va en el respaldo).

type Fetch = typeof fetch

async function pedir(fetchFn: Fetch, url: string, init: RequestInit, nombre: string): Promise<Response> {
  let r: Response
  try {
    r = await fetchFn(url, init)
  } catch (e) {
    if (init.signal?.aborted) throw new ErrorIA('tiempo', `${nombre} no respondió a tiempo y se cortó la llamada.`)
    // "Failed to fetch" / "Load failed": sin internet o el navegador bloqueó la llamada.
    throw new ErrorIA('red', `No se pudo conectar con ${nombre}. Revisa tu internet (detalle: ${textoDeError(e)}).`)
  }
  if (r.ok) return r
  const cuerpo = await r.text().catch(() => '')
  const espera = Number(r.headers.get('retry-after')) || undefined
  if (r.status === 401 || r.status === 403 || /API_KEY_INVALID|invalid api key/i.test(cuerpo)) {
    throw new ErrorIA('clave', `${nombre} no aceptó la clave. Revísala en Ajustes.`)
  }
  if (r.status === 429) {
    throw new ErrorIA('limite', `Se alcanzó el límite de uso de ${nombre}${espera ? `. Se puede reintentar en ${espera} segundos` : ''}.`, espera)
  }
  if (r.status >= 500) throw new ErrorIA('servicio', `${nombre} tiene un problema ahora (error ${r.status}). Inténtalo más tarde.`)
  throw new ErrorIA('servicio', `${nombre} respondió con un error ${r.status}: ${cuerpo.slice(0, 200)}`)
}

// ---- Groq (compatible con la API de OpenAI) ----
export function conectorGroq(clave: string, modelo: string, fetchFn: Fetch = fetch): ConectorIA {
  return {
    proveedor: 'groq',
    modelo,
    async generar(p: PeticionIA): Promise<RespuestaIA> {
      if (p.mensajes.some((m) => m.imagenes?.length)) throw new ErrorIA('servicio', 'Este modelo de Groq no lee fotos. Usa Gemini o Claude para las fotos.')
      const r = await pedir(
        fetchFn,
        'https://api.groq.com/openai/v1/chat/completions',
        {
          method: 'POST',
          signal: p.senal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clave}` },
          body: JSON.stringify({
            model: modelo,
            max_tokens: p.maxTokens,
            messages: [{ role: 'system', content: p.sistema }, ...p.mensajes.map((m) => ({ role: m.rol === 'usuario' ? 'user' : 'assistant', content: m.texto }))],
            ...(p.json ? { response_format: { type: 'json_object' } } : {}),
          }),
        },
        'Groq',
      )
      const datos = (await r.json()) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number }; model?: string }
      const texto = datos.choices?.[0]?.message?.content
      if (typeof texto !== 'string') throw new ErrorIA('respuesta', 'Groq respondió sin texto.')
      const num = (h: string) => (r.headers.get(h) === null ? undefined : Number(r.headers.get(h)))
      return {
        texto,
        uso: { entrada: datos.usage?.prompt_tokens ?? 0, salida: datos.usage?.completion_tokens ?? 0 },
        modelo: datos.model ?? modelo,
        // Según la documentación de Groq: "-requests" es por día y "-tokens" es por minuto.
        restantes: { consultasDia: num('x-ratelimit-remaining-requests'), tokensMinuto: num('x-ratelimit-remaining-tokens') },
      }
    },
  }
}

// ---- Google Gemini (API REST generateContent) ----
export function conectorGemini(clave: string, modelo: string, fetchFn: Fetch = fetch): ConectorIA {
  return {
    proveedor: 'gemini',
    modelo,
    async generar(p: PeticionIA): Promise<RespuestaIA> {
      const r = await pedir(
        fetchFn,
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`,
        {
          method: 'POST',
          signal: p.senal,
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': clave },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: p.sistema }] },
            contents: p.mensajes.map((m) => ({
              role: m.rol === 'usuario' ? 'user' : 'model',
              parts: [...(m.imagenes ?? []).map((i) => ({ inlineData: { mimeType: i.mime, data: i.base64 } })), { text: m.texto }],
            })),
            generationConfig: { maxOutputTokens: p.maxTokens, ...(p.json ? { responseMimeType: 'application/json' } : {}) },
          }),
        },
        'Gemini',
      )
      const datos = (await r.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number }
        modelVersion?: string
      }
      const c = datos.candidates?.[0]
      if (c?.finishReason === 'SAFETY' || c?.finishReason === 'PROHIBITED_CONTENT') throw new ErrorIA('rechazo', 'Gemini no quiso responder esta consulta.')
      const texto = c?.content?.parts?.map((x) => x.text ?? '').join('')
      if (!texto) throw new ErrorIA('respuesta', 'Gemini respondió sin texto.')
      const u = datos.usageMetadata
      return {
        texto,
        // Lo que el modelo "piensa" también se cobra como salida.
        uso: { entrada: u?.promptTokenCount ?? 0, salida: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0) },
        modelo: datos.modelVersion ?? modelo,
      }
    },
  }
}

// ---- Claude (SDK oficial de Anthropic) ----
type ClienteClaude = Pick<Anthropic, 'messages'>
export type CrearClienteClaude = (clave: string) => Promise<ClienteClaude>

// Se carga el SDK solo al usar Claude. "dangerouslyAllowBrowser": la app llama directo desde
// el dispositivo con la clave que Miky escribió; no hay servidor que la guarde.
// Sin reintentos automáticos y con 60 s de límite: así una llamada nunca se queda colgada
// (el SDK, por defecto, espera hasta 10 minutos y reintenta).
const clienteReal: CrearClienteClaude = async (clave) => {
  const { default: AnthropicSdk } = await import('@anthropic-ai/sdk')
  return new AnthropicSdk({ apiKey: clave, dangerouslyAllowBrowser: true, maxRetries: 0, timeout: 60_000 })
}

export function conectorClaude(clave: string, modelo: string, crearCliente: CrearClienteClaude = clienteReal): ConectorIA {
  return {
    proveedor: 'claude',
    modelo,
    async generar(p: PeticionIA): Promise<RespuestaIA> {
      let AnthropicSdk: typeof Anthropic
      let cliente: ClienteClaude
      try {
        AnthropicSdk = (await import('@anthropic-ai/sdk')).default
        cliente = await crearCliente(clave)
      } catch (e) {
        // Pasa si la app está desactualizada o sin internet y no pudo cargar la parte de Claude.
        throw new ErrorIA('red', `No se pudo cargar la conexión con Claude. Revisa tu internet o actualiza la app (detalle: ${textoDeError(e)}).`)
      }
      let respuesta: Anthropic.Message
      try {
        respuesta = await cliente.messages.create({
          model: modelo,
          max_tokens: p.maxTokens,
          system: p.sistema + (p.json ? '\n\nResponde solo con JSON válido, sin texto antes ni después.' : ''),
          // Poco esfuerzo = menos tokens = más barato. Las preguntas de comprensión piden esfuerzo medio.
          output_config: { effort: p.esfuerzo ?? 'low' },
          messages: p.mensajes.map((m) => ({
            role: m.rol === 'usuario' ? ('user' as const) : ('assistant' as const),
            content: [
              ...(m.imagenes ?? []).map((i) => ({
                type: 'image' as const,
                source: { type: 'base64' as const, media_type: i.mime as 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif', data: i.base64 },
              })),
              { type: 'text' as const, text: m.texto },
            ],
          })),
        }, { signal: p.senal })
      } catch (e) {
        const detalle = textoDeError(e)
        if (e instanceof AnthropicSdk.APIUserAbortError || e instanceof AnthropicSdk.APIConnectionTimeoutError) throw new ErrorIA('tiempo', 'Claude no respondió a tiempo y se cortó la llamada.')
        if (e instanceof AnthropicSdk.AuthenticationError || e instanceof AnthropicSdk.PermissionDeniedError) throw new ErrorIA('clave', `Claude no aceptó la clave. Revísala en Ajustes (detalle: ${detalle}).`)
        if (e instanceof AnthropicSdk.RateLimitError) {
          const espera = Number(e.headers?.get?.('retry-after')) || undefined
          throw new ErrorIA('limite', `Se alcanzó el límite de uso de Claude (detalle: ${detalle}).`, espera)
        }
        if (e instanceof AnthropicSdk.APIConnectionError) throw new ErrorIA('red', `No se pudo conectar con Claude. Revisa tu internet (detalle: ${detalle}).`)
        if (e instanceof AnthropicSdk.APIError && /credit balance/i.test(detalle)) {
          throw new ErrorIA('servicio', `Tu cuenta de Anthropic no tiene saldo suficiente. Si acabas de cargarlo, espera unos minutos (detalle: ${detalle}).`)
        }
        if (e instanceof AnthropicSdk.APIError) throw new ErrorIA('servicio', `Claude respondió con un error ${e.status ?? ''}: ${detalle}`)
        throw new ErrorIA('servicio', `Falló la llamada a Claude: ${detalle}`)
      }
      if (respuesta.stop_reason === 'refusal') throw new ErrorIA('rechazo', 'Claude no quiso responder esta consulta.')
      const texto = respuesta.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('')
      if (!texto) throw new ErrorIA('respuesta', 'Claude respondió sin texto.')
      return { texto, uso: { entrada: respuesta.usage.input_tokens, salida: respuesta.usage.output_tokens }, modelo: respuesta.model }
    },
  }
}

export function crearConector(proveedor: IdProveedor, clave: string, modelo: string): ConectorIA {
  const base = proveedor === 'groq' ? conectorGroq(clave, modelo) : proveedor === 'gemini' ? conectorGemini(clave, modelo) : conectorClaude(clave, modelo)
  return conTiempoLimite(base)
}
