// Capa de IA intercambiable (hito 5). Cada proveedor tiene un "conector" con la misma forma,
// así la app puede cambiar de Groq a Gemini o a Claude sin reescribir nada más.

export type IdProveedor = 'groq' | 'gemini' | 'claude'

export type Tarea = 'preguntas' | 'calificar' | 'tutor' | 'prueba' | 'leer-imagenes' | 'indice'

// "ancho" y "alto" (en píxeles), si se conocen, sirven para estimar el costo de la imagen antes de enviarla.
export type ImagenIA = { mime: string; base64: string; ancho?: number; alto?: number }
export type MensajeIA = { rol: 'usuario' | 'asistente'; texto: string; imagenes?: ImagenIA[] }

export type PeticionIA = {
  sistema: string
  mensajes: MensajeIA[]
  maxTokens: number
  json?: boolean // pedir que responda solo con JSON
  senal?: AbortSignal // para cortar la llamada si tarda demasiado
  esfuerzo?: 'low' | 'medium' // cuánto piensa el modelo (solo Claude); por defecto, poco
}

export type UsoIA = { entrada: number; salida: number }

export type RespuestaIA = {
  texto: string
  uso: UsoIA
  modelo: string
  // Lo que queda de la capa gratis, si el proveedor lo informa (Groq sí; Gemini no).
  restantes?: { consultasDia?: number; tokensMinuto?: number }
}

export interface ConectorIA {
  proveedor: IdProveedor
  modelo: string
  generar(p: PeticionIA): Promise<RespuestaIA>
}

// Errores con un motivo claro, para mostrar un aviso entendible y decidir qué hacer.
export type TipoErrorIA = 'clave' | 'limite' | 'red' | 'servicio' | 'respuesta' | 'rechazo' | 'tiempo'

export class ErrorIA extends Error {
  readonly tipo: TipoErrorIA
  readonly reintentarEnSegundos?: number
  constructor(tipo: TipoErrorIA, mensaje: string, reintentarEnSegundos?: number) {
    super(mensaje)
    this.name = 'ErrorIA'
    this.tipo = tipo
    this.reintentarEnSegundos = reintentarEnSegundos
  }
}

export const NOMBRES_PROVEEDOR: Record<IdProveedor, string> = {
  groq: 'Groq',
  gemini: 'Google Gemini',
  claude: 'Claude (Anthropic)',
}

// Tiempo máximo que se espera a un proveedor en cada llamada.
export const TIEMPO_LIMITE_MS = 60_000

// Envuelve un conector para que ninguna llamada espere más de "ms": corta la conexión con la
// señal y, aunque el proveedor no la respete, la llamada termina igual con un error claro.
export function conTiempoLimite(conector: ConectorIA, ms = TIEMPO_LIMITE_MS): ConectorIA {
  const nombre = NOMBRES_PROVEEDOR[conector.proveedor]
  return {
    proveedor: conector.proveedor,
    modelo: conector.modelo,
    generar(p: PeticionIA): Promise<RespuestaIA> {
      const control = new AbortController()
      let reloj: ReturnType<typeof setTimeout> | undefined
      const limite = new Promise<never>((_, rechazar) => {
        reloj = setTimeout(() => {
          control.abort()
          rechazar(new ErrorIA('tiempo', `${nombre} no respondió en ${Math.round(ms / 1000)} segundos. Revisa tu internet e inténtalo de nuevo en un rato.`))
        }, ms)
      })
      return Promise.race([conector.generar({ ...p, senal: control.signal }), limite]).finally(() => clearTimeout(reloj))
    },
  }
}

// Texto de un error cualquiera, para mostrarlo tal cual (nunca un mensaje vacío).
export function textoDeError(e: unknown): string {
  if (e instanceof Error) return e.message || e.name || 'Error sin descripción.'
  if (typeof e === 'string' && e) return e
  try {
    return JSON.stringify(e) ?? 'Error desconocido.'
  } catch {
    return 'Error desconocido.'
  }
}
