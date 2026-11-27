import { db, nuevoId } from './db.ts'
import type { Intento, Nota, Tarjeta, TipoActividad } from './tipos.ts'
import { armarCola, type ColaDelDia } from '../motor/cola.ts'
import { diaDeEstudio } from '../motor/dia.ts'
import { calificar, medidorDeRecuerdo, memoriaNueva } from '../motor/memoria.ts'
import { TOPE_MINUTOS_MAXIMO, TOPE_MINUTOS_MINIMO, TOPE_MINUTOS_POR_DEFECTO } from '../motor/reglas.ts'

// Guarda y lee lo que usa el motor de repaso. La lógica en sí está en src/motor.

export type DatosTarjeta = {
  cursoId: string
  temaId: string
  tipo: TipoActividad
  pregunta?: string
  respuesta?: string
  origen?: Tarjeta['origen']
}

export async function crearTarjeta(datos: DatosTarjeta, ahora = new Date()): Promise<string> {
  const id = nuevoId()
  await db.tarjetas.add({
    id,
    cursoId: datos.cursoId,
    temaId: datos.temaId,
    tipo: datos.tipo,
    pregunta: datos.pregunta ?? '',
    respuesta: datos.respuesta ?? '',
    origen: datos.origen ?? 'manual',
    memoria: memoriaNueva(ahora),
    creado: ahora.toISOString(),
  })
  return id
}

export type Respuesta = {
  tarjetaId: string
  nota: Nota
  resultado: Intento['resultado']
  segundos?: number
}

// Registra un intento: calcula la nueva memoria y guarda tarjeta e intento juntos.
export async function registrarRespuesta(r: Respuesta, ahora = new Date()): Promise<Intento> {
  const tarjeta = await db.tarjetas.get(r.tarjetaId)
  if (!tarjeta) throw new Error('La tarjeta no existe.')
  const curso = await db.cursos.get(tarjeta.cursoId)
  if (!curso) throw new Error('El curso de esta tarjeta no existe.')

  // El cálculo va fuera de la transacción: Dexie no permite esperar otras cosas dentro de ella.
  const memoriaDespues = await calificar(tarjeta.memoria, tarjeta.id, r.nota, curso, ahora)
  const intento: Intento = {
    id: nuevoId(),
    tarjetaId: tarjeta.id,
    cursoId: tarjeta.cursoId,
    temaId: tarjeta.temaId,
    tipo: tarjeta.tipo,
    fecha: ahora.toISOString(),
    dia: diaDeEstudio(ahora),
    resultado: r.resultado,
    nota: r.nota,
    segundos: r.segundos,
    corregida: false,
    memoriaAntes: tarjeta.memoria,
    memoriaDespues,
  }
  await db.transaction('rw', db.tarjetas, db.intentos, async () => {
    await db.tarjetas.update(tarjeta.id, { memoria: memoriaDespues, aplazadaHasta: undefined })
    await db.intentos.add(intento)
  })
  return intento
}

// Miky corrige la nota (por ejemplo, si la IA calificó mal una explicación).
// Solo se puede corregir el último intento de cada tarjeta, para no reescribir la historia.
export async function corregirNota(intentoId: string, nota: Nota): Promise<Intento> {
  const intento = await db.intentos.get(intentoId)
  if (!intento) throw new Error('El intento no existe.')
  const ultimo = (await db.intentos.where('tarjetaId').equals(intento.tarjetaId).sortBy('fecha')).at(-1)
  if (ultimo?.id !== intento.id) throw new Error('Solo se puede corregir la última nota de cada pregunta.')
  const curso = await db.cursos.get(intento.cursoId)
  if (!curso) throw new Error('El curso de esta tarjeta no existe.')

  const memoriaDespues = await calificar(intento.memoriaAntes, intento.tarjetaId, nota, curso, new Date(intento.fecha))
  const corregido: Intento = { ...intento, nota, corregida: true, memoriaDespues }
  await db.transaction('rw', db.tarjetas, db.intentos, async () => {
    await db.tarjetas.update(intento.tarjetaId, { memoria: memoriaDespues })
    await db.intentos.put(corregido)
  })
  return corregido
}

export async function ultimoDiaDeEstudio(): Promise<string | null> {
  return (await db.intentos.orderBy('dia').last())?.dia ?? null
}

export async function leerTope(): Promise<number> {
  return (await db.ajustes.get('topeMinutos'))?.valor ?? TOPE_MINUTOS_POR_DEFECTO
}

export async function guardarTope(minutos: number): Promise<void> {
  if (!Number.isInteger(minutos) || minutos < TOPE_MINUTOS_MINIMO || minutos > TOPE_MINUTOS_MAXIMO) {
    throw new Error(`El tope debe ser un número entero entre ${TOPE_MINUTOS_MINIMO} y ${TOPE_MINUTOS_MAXIMO} minutos.`)
  }
  await db.ajustes.put({ clave: 'topeMinutos', valor: minutos })
}

// Arma la cola de hoy y guarda qué tarjetas se movieron a otros días (sin tocar su memoria).
export async function colaDeHoy(ahora = new Date()): Promise<ColaDelDia> {
  const [tarjetas, cursos, topeMinutos, ultimoDiaEstudio, recuerdoDe] = await Promise.all([
    db.tarjetas.toArray(),
    db.cursos.toArray(),
    leerTope(),
    ultimoDiaDeEstudio(),
    medidorDeRecuerdo(),
  ])
  const cola = armarCola({ tarjetas, cursos, ahora, topeMinutos, ultimoDiaEstudio, recuerdoDe })
  if (cola.aplazar.length > 0) {
    await db.tarjetas.bulkUpdate(cola.aplazar.map((a) => ({ key: a.tarjetaId, changes: { aplazadaHasta: a.hasta } as Partial<Tarjeta> })))
  }
  return cola
}
