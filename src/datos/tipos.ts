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

// Datos propios de este dispositivo. No viajan en el respaldo.
export type DatoDispositivo = {
  clave: 'ultimoRespaldo'
  valor: string
}
