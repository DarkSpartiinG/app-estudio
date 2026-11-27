// Reglas del motor de repaso. Todas las aprobó Miky el 27 de noviembre de 2026 (hito 3).
// Están juntas aquí para poder cambiarlas en un solo lugar.

import type { TipoActividad } from '../datos/tipos.ts'

/** 1. Días completos sin estudiar a partir de los cuales hay "atraso". */
export const DIAS_PARA_ATRASO = 3

/** 2. Con atraso, el primer día solo se usa esta fracción del tope; el resto se reparte. */
export const FRACCION_TOPE_CON_ATRASO = 0.5

/** 2 y 4. En cuántos días siguientes se reparte lo que no entra hoy. */
export const DIAS_PARA_REPARTIR = 5

/** 3. Tope diario de repaso por defecto, en minutos (se cambia en Ajustes). */
export const TOPE_MINUTOS_POR_DEFECTO = 20
export const TOPE_MINUTOS_MINIMO = 5
export const TOPE_MINUTOS_MAXIMO = 180

/** 3. Minutos estimados por repaso, según el tipo de actividad. */
export const MINUTOS_POR_TIPO: Record<TipoActividad, number> = {
  pregunta: 1,
  explicacion: 3,
  ejercicio: 5,
  relacionar: 3,
}

/** 5. Desde cuántos días antes del examen sube la meta, y hasta cuánto. */
export const DIAS_SUBIDA_ANTES_DE_EXAMEN = 14
export const META_ANTES_DE_EXAMEN = 0.95

/** 5. Si un repaso cayera después del examen, se adelanta a 1–3 días antes. */
export const DIAS_ANTES_DE_EXAMEN_MIN = 1
export const DIAS_ANTES_DE_EXAMEN_MAX = 3

/** 6. Cursos en mantenimiento: meta más baja y al menos 30 días entre repasos. */
export const META_MANTENIMIENTO = 0.8
export const DIAS_MINIMOS_MANTENIMIENTO = 30

/** 7. Nunca más de 6 meses sin ver algo. */
export const DIAS_MAXIMOS_ENTRE_REPASOS = 182

/** 10. El día de estudio empieza a las 4 a. m. (estudiar a la 1 a. m. cuenta como el día anterior). */
export const HORA_INICIO_DEL_DIA = 4

/** 11. Mover un poco al azar las fechas lejanas para que no se junten repasos. */
export const MOVER_FECHAS_AL_AZAR = true

/** 12. Un tema está "dominado" si todos sus próximos repasos están a 3 semanas o más. */
export const DIAS_PARA_DOMINADO = 21
