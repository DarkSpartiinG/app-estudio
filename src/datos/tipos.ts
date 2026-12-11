// Forma de los datos que la app guarda en el dispositivo.

export type TipoEstudio = 'teoria' | 'calculo' | 'ejercicios'

export const TIPOS_ESTUDIO: { valor: TipoEstudio; nombre: string }[] = [
  { valor: 'teoria', nombre: 'Teoría' },
  { valor: 'calculo', nombre: 'Cálculo' },
  { valor: 'ejercicios', nombre: 'Ejercicios' },
]

export type Dificultad = 1 | 2 | 3 | 4 | 5

export const NOMBRES_DIFICULTAD: Record<Dificultad, string> = {
  1: 'Muy fácil',
  2: 'Fácil',
  3: 'Normal',
  4: 'Difícil',
  5: 'Muy difícil',
}

export type Examen = {
  id: string
  nombre: string // "Parcial", "Final", "Sustitutorio"...
  fecha: string // AAAA-MM-DD
}

export type EstadoCurso = 'activo' | 'mantenimiento'

export type Curso = {
  id: string
  nombre: string
  ciclo: string // opcional: "" si no se indica (por ejemplo "2026-2")
  tipos: TipoEstudio[] // al menos uno
  dificultad: Dificultad
  horasSemana: number
  metaRecuerdo: number // entre 0 y 1; 0.9 = 90%
  examenes: Examen[]
  estado: EstadoCurso
  creado: string // fecha y hora ISO
  actualizado: string
  terminado?: string // cuándo pasó a mantenimiento
}

// ---- Temario (hito 4a) ----

export type Enfoque = 'entender' | 'practicar' | 'memorizar' | 'examen'

export const ENFOQUES: { valor: Enfoque; nombre: string }[] = [
  { valor: 'entender', nombre: 'Entender el concepto' },
  { valor: 'practicar', nombre: 'Practicar ejercicios' },
  { valor: 'memorizar', nombre: 'Memorizar fórmulas o definiciones' },
  { valor: 'examen', nombre: 'Preparar examen' },
]

export type Tema = {
  id: string
  cursoId: string
  nombre: string
  orden: number // 0, 1, 2... dentro del curso
  enfoque: Enfoque
  creado: string
  // Tema previo que sugirió la IA (no está en las fuentes de Miky): se crea vacío y marcado.
  sugeridoPorIA?: { motivo: string }
}

// ---- Fuentes (hito 4b) ----
// Un PDF o una foto, por curso. Su texto se guarda por página y se divide en "partes"
// (capítulos y secciones). Cada parte se asigna a uno o varios temas: en el hito 5 la IA
// recibe solo las partes del tema que se pida, y cada pregunta guardará de qué parte salió.

export type TipoFuente = 'pdf' | 'imagen'

// procesando: leyendo el texto · lista: lista para usar · sin-texto: PDF escaneado (se tratará como fotos)
// error: no se pudo leer · sin-archivo: vino de un respaldo "sin fuentes" (falta el archivo)
export type EstadoFuente = 'procesando' | 'lista' | 'sin-texto' | 'error' | 'sin-archivo'

export const NOMBRES_ESTADO_FUENTE: Record<EstadoFuente, string> = {
  procesando: 'Leyendo…',
  lista: 'Lista',
  'sin-texto': 'Sin texto (escaneado): se tratará como fotos',
  error: 'No se pudo leer',
  'sin-archivo': 'Falta el archivo (vino de un respaldo sin fuentes)',
}

// ia: índice de temas que propuso la IA y Miky aprobó (hito 5b)
export type MetodoPartes = 'indice' | 'titulos' | 'bloques' | 'ia'

export type Rango = { desde: number; hasta: number }
export type TemaPropuesto = { nombre: string; rangos: Rango[]; resumen: string }
// Índice que propuso la IA y que Miky todavía no aprueba (se guarda para no pagarlo dos veces).
// Tema previo que el documento da por sabido y no explica: sugerencia de la IA, sin páginas.
export type TemaSugerido = { nombre: string; motivo: string; antesDe: string }
export type PropuestaIndice = { resumen: string; temas: TemaPropuesto[]; sinContenido: number[]; sugeridos?: TemaSugerido[]; fecha: string; costoSoles: number }

export type Fuente = {
  id: string
  cursoId: string
  tipo: TipoFuente
  nombre: string
  mime: string
  bytes: number
  paginas: number
  metodo?: MetodoPartes
  estado: EstadoFuente
  error?: string
  creado: string
  resumen?: string // resumen del documento que hizo la IA al armar el índice (contexto para las preguntas)
  propuestaIndice?: PropuestaIndice
  carpetaId?: string // sin carpeta: está suelta en el curso
}

// Carpeta de fuentes dentro de un curso (un solo nivel).
export type Carpeta = { id: string; cursoId: string; nombre: string; creado: string }

export type ArchivoFuente = { fuenteId: string; datos: Blob }

export type PaginaFuente = {
  id: string
  fuenteId: string
  numero: number
  texto: string // lo que se sacó del PDF en el dispositivo
  // Páginas con poco texto (diapositivas con imágenes o diagramas):
  //   ia: la IA leyó la imagen y su contenido está en textoImagen
  //   vacia: no tiene contenido de estudio (en blanco, portada...): no se manda a la IA
  //   omitida: Miky prefirió no analizarla; se usa solo su texto del PDF
  lectura?: 'ia' | 'vacia' | 'omitida'
  textoImagen?: string
}

export type Parte = {
  id: string
  fuenteId: string
  cursoId: string
  padreId: string | null // null = capítulo; si no, es una sección de ese capítulo
  titulo: string
  desde: number
  hasta: number
  orden: number
  sugerirTema: boolean
  temaIds: string[]
  resumen?: string // en las partes del índice por IA: de qué trata ese tema
}

// ---- Repaso (hito 3) ----

// Cada pregunta, ejercicio o reto de explicación es una "tarjeta" con su propio registro de memoria.
export type TipoActividad = 'pregunta' | 'explicacion' | 'ejercicio' | 'relacionar'

export const NOMBRES_TIPO_ACTIVIDAD: Record<TipoActividad, string> = {
  pregunta: 'Pregunta',
  explicacion: 'Explicar con tus palabras',
  ejercicio: 'Ejercicio',
  relacionar: 'Relacionar con otro tema',
}

// Las cuatro notas de cada intento.
export type Nota = 'olvidado' | 'dificil' | 'bien' | 'facil'

export const NOMBRES_NOTA: Record<Nota, string> = {
  olvidado: 'Olvidado',
  dificil: 'Me costó',
  bien: 'Bien',
  facil: 'Muy fácil',
}

// Registro de memoria de FSRS, con las fechas como texto ISO para que viaje bien en el respaldo.
export type Memoria = {
  stability: number
  difficulty: number
  state: number // 0 nueva, 1 aprendiendo, 2 en repaso, 3 reaprendiendo
  scheduleStatus: string
  dueAt: string // cuándo toca el próximo repaso
  lastReviewAt: string | null
  reps: number
  lapses: number
  scheduledDays: number
  learningStep: number
}

export type Tarjeta = {
  id: string
  cursoId: string
  temaId: string
  tipo: TipoActividad
  pregunta: string // lo que se muestra primero
  respuesta: string // lo que se muestra al tocar "Mostrar respuesta"
  origen: 'manual' | 'ia'
  memoria: Memoria
  aplazadaHasta?: string // día de estudio: no entró en el tope y se movió sin tocar su memoria
  creado: string
  // Hito 5: las preguntas de la IA llegan "por revisar" y no entran al repaso hasta aprobarlas.
  // Sin este campo, la pregunta ya está aprobada (las escritas a mano no lo llevan).
  revision?: 'pendiente'
  // De qué fuente y qué páginas salió (para citarla).
  origenFuente?: { fuenteId: string; parteId: string; desde: number; hasta: number; paginas?: number[] }
  // Lo que añadió la IA y no está en las fuentes (hito 5b). Se sigue viendo al repasar.
  //   notas: lo que la IA dice que añadió · datos: números que la app no encontró en las fuentes
  //   sinFuentes: viene de un tema sugerido por la IA (nada está en las fuentes)
  // Además, dentro de la pregunta y la respuesta, lo añadido va entre [IA] y [/IA].
  agregadoIA?: { notas: string[]; datos: string[]; sinFuentes?: boolean }
}

// Datos que se guardan por intento (SPEC.md).
export type Intento = {
  id: string
  tarjetaId: string
  cursoId: string
  temaId: string
  tipo: TipoActividad
  fecha: string // fecha y hora ISO
  dia: string // día de estudio (empieza a las 4 a. m.)
  resultado: 'correcta' | 'incorrecta' | 'abierta'
  nota: Nota
  segundos?: number // tiempo de respuesta
  corregida: boolean // si Miky corrigió la nota
  memoriaAntes: Memoria
  memoriaDespues: Memoria
}

// Ajustes generales que viajan en el respaldo.
// Ajustes generales que viajan en el respaldo. Gasto: tipo de cambio y topes en soles.
export type Ajuste = { clave: 'topeMinutos' | 'tipoCambio' | 'topeSolesDia' | 'topeSolesMes'; valor: number }

// Datos propios de este dispositivo. No viajan en el respaldo.
//   modoIA: 'auto' (el más barato que funcione) o el id de un proveedor fijo.
//   pagoConfirmado: el día de estudio en que Miky aceptó gastar dinero real.
//   ordenFuentes: cómo se ordena la lista de fuentes.
export type DatoDispositivo = {
  clave: 'ultimoRespaldo' | 'modoIA' | 'pagoConfirmado' | 'ordenFuentes'
  valor: string
}

// ---- IA (hito 5) ----

// Configuración de un proveedor en ESTE dispositivo. La clave nunca viaja en el respaldo.
export type ConfigProveedor = {
  id: 'groq' | 'gemini' | 'claude'
  clave: string
  modelo: string
  dePago: boolean // si la cuenta tiene forma de pago (Claude: siempre)
  apto: boolean | null // pasó la prueba de calidad (null = todavía no se probó)
  agotadoHasta?: string // se acabó lo gratis: no se usa hasta esta fecha y hora (ISO)
  guardado: string
}

// Una consulta hecha a la IA, para el contador de gasto.
export type Consumo = {
  id: string
  fecha: string
  dia: string // día de estudio
  proveedor: 'groq' | 'gemini' | 'claude'
  modelo: string
  tarea: 'preguntas' | 'calificar' | 'tutor' | 'prueba' | 'leer-imagenes' | 'indice'
  entrada: number // tokens
  salida: number
  dePago: boolean
  costoUSD: number
}

// Lo que ya se generó, para no repetir consultas: un trozo de una parte, para un tema.
export type Generacion = {
  id: string
  temaId: string
  parteId: string
  trozo: number // si la parte era larga, se dividió en trozos (0, 1, 2...)
  desde: number
  hasta: number
  fecha: string
  preguntas: number
  proveedor: 'groq' | 'gemini' | 'claude'
}
