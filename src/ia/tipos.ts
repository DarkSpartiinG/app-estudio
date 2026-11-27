// Capa de IA intercambiable (hito 5). Cada proveedor tiene un "conector" con la misma forma,
// así la app puede cambiar de Groq a Gemini o a Claude sin reescribir nada más.

export type IdProveedor = 'groq' | 'gemini' | 'claude'

export type Tarea = 'preguntas' | 'calificar' | 'tutor' | 'prueba'

export type MensajeIA = { rol: 'usuario' | 'asistente'; texto: string; imagenes?: { mime: string; base64: string }[] }

export type PeticionIA = {
  sistema: string
  mensajes: MensajeIA[]
  maxTokens: number
  json?: boolean // pedir que responda solo con JSON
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
export type TipoErrorIA = 'clave' | 'limite' | 'red' | 'servicio' | 'respuesta' | 'rechazo'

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
