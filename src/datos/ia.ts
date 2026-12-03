import { db, nuevoId } from './db.ts'
import type { Ajuste, ConfigProveedor, Consumo } from './tipos.ts'
import { diaDeEstudio } from '../motor/dia.ts'
import { crearConector } from '../ia/conectores.ts'
import { candidatos, decidirGasto, type DecisionGasto, type ModoIA } from '../ia/politica.ts'
import { aSoles, costoUSD, estimarTokens, infoModelo, MODELO_POR_DEFECTO, TIPO_DE_CAMBIO_POR_DEFECTO, tokensDeImagen } from '../ia/precios.ts'
import { ErrorIA, type ConectorIA, type IdProveedor, type PeticionIA, type RespuestaIA, type Tarea } from '../ia/tipos.ts'

// Guardado y uso de la IA: proveedores (solo en este dispositivo), gasto y la consulta en sí.

// ---- Ajustes de gasto (viajan en el respaldo) ----
// Topes por defecto, bajos a propósito: se cambian en Ajustes.
export const TOPE_DIA_POR_DEFECTO = 1 // S/ 1 al día
export const TOPE_MES_POR_DEFECTO = 5 // S/ 5 al mes

const POR_DEFECTO: Record<Exclude<Ajuste['clave'], 'topeMinutos'>, number> = {
  tipoCambio: TIPO_DE_CAMBIO_POR_DEFECTO,
  topeSolesDia: TOPE_DIA_POR_DEFECTO,
  topeSolesMes: TOPE_MES_POR_DEFECTO,
}
const RANGOS: typeof POR_DEFECTO = { tipoCambio: 20, topeSolesDia: 1000, topeSolesMes: 10_000 }

export async function leerAjusteGasto(clave: keyof typeof POR_DEFECTO): Promise<number> {
  return (await db.ajustes.get(clave))?.valor ?? POR_DEFECTO[clave]
}

export async function guardarAjusteGasto(clave: keyof typeof POR_DEFECTO, valor: number): Promise<void> {
  const minimo = clave === 'tipoCambio' ? 0.1 : 0
  if (!Number.isFinite(valor) || valor < minimo || valor > RANGOS[clave]) {
    throw new Error(clave === 'tipoCambio' ? 'El tipo de cambio debe estar entre 0,1 y 20.' : `El tope debe estar entre 0 y ${RANGOS[clave]} soles.`)
  }
  await db.ajustes.put({ clave, valor: Math.round(valor * 100) / 100 })
}

// ---- Proveedores (solo en este dispositivo; la clave nunca va en el respaldo) ----

export async function leerProveedores(): Promise<ConfigProveedor[]> {
  return db.proveedores.toArray()
}

export async function guardarProveedor(id: IdProveedor, datos: { clave?: string; modelo?: string; dePago?: boolean }, ahora = new Date()): Promise<void> {
  const actual = await db.proveedores.get(id)
  const clave = (datos.clave ?? actual?.clave ?? '').trim()
  const modelo = datos.modelo ?? actual?.modelo ?? MODELO_POR_DEFECTO[id]
  if (!infoModelo(modelo) || infoModelo(modelo)!.proveedor !== id) throw new Error('Ese modelo no es de este proveedor.')
  const cambioLaClave = actual?.clave !== clave || actual?.modelo !== modelo
  await db.proveedores.put({
    id,
    clave,
    modelo,
    // Claude no tiene capa gratis: siempre es de pago.
    dePago: id === 'claude' ? true : (datos.dePago ?? actual?.dePago ?? false),
    // Con otra clave u otro modelo, la prueba de calidad se repite.
    apto: cambioLaClave ? null : (actual?.apto ?? null),
    agotadoHasta: cambioLaClave ? undefined : actual?.agotadoHasta,
    guardado: ahora.toISOString(),
  })
}

export async function borrarProveedor(id: IdProveedor): Promise<void> {
  await db.proveedores.delete(id)
}

export async function marcarApto(id: IdProveedor, apto: boolean): Promise<void> {
  await db.proveedores.update(id, { apto })
}

export async function leerModo(): Promise<ModoIA> {
  return ((await db.dispositivo.get('modoIA'))?.valor as ModoIA | undefined) ?? 'auto'
}

export async function guardarModo(modo: ModoIA): Promise<void> {
  await db.dispositivo.put({ clave: 'modoIA', valor: modo })
}

// ---- Gasto ----

export type ResumenGasto = {
  hoySoles: number
  mesSoles: number
  consultasHoy: Partial<Record<IdProveedor, number>>
  tipoDeCambio: number
  topeDiaSoles: number
  topeMesSoles: number
  confirmadoHoy: boolean
}

export async function resumenGasto(ahora = new Date()): Promise<ResumenGasto> {
  const dia = diaDeEstudio(ahora)
  const mes = dia.slice(0, 7)
  const [tipoDeCambio, topeDiaSoles, topeMesSoles, delMes, confirmado] = await Promise.all([
    leerAjusteGasto('tipoCambio'),
    leerAjusteGasto('topeSolesDia'),
    leerAjusteGasto('topeSolesMes'),
    db.consumos.where('dia').startsWith(mes).toArray(),
    db.dispositivo.get('pagoConfirmado'),
  ])
  const consultasHoy: ResumenGasto['consultasHoy'] = {}
  let hoyUSD = 0
  let mesUSD = 0
  for (const c of delMes) {
    mesUSD += c.costoUSD
    if (c.dia === dia) {
      hoyUSD += c.costoUSD
      consultasHoy[c.proveedor] = (consultasHoy[c.proveedor] ?? 0) + 1
    }
  }
  return {
    hoySoles: aSoles(hoyUSD, tipoDeCambio),
    mesSoles: aSoles(mesUSD, tipoDeCambio),
    consultasHoy,
    tipoDeCambio,
    topeDiaSoles,
    topeMesSoles,
    confirmadoHoy: confirmado?.valor === dia,
  }
}

export async function marcarPagoConfirmado(ahora = new Date()): Promise<void> {
  await db.dispositivo.put({ clave: 'pagoConfirmado', valor: diaDeEstudio(ahora) })
}

async function registrarConsumo(c: Omit<Consumo, 'id' | 'dia' | 'fecha'>, ahora: Date): Promise<void> {
  await db.consumos.add({ ...c, id: nuevoId(), fecha: ahora.toISOString(), dia: diaDeEstudio(ahora) })
}

// ---- La consulta ----

// Lo que la pantalla debe mostrar para que Miky decida si gasta dinero real.
// "elegido": Miky pidió usar este proveedor (por ejemplo, la prueba de calidad), no es que se acabó lo gratis.
export type PedidoDePago = { proveedor: IdProveedor; modelo: string; costoEstimadoSoles: number; hoySoles: number; topeDiaSoles: number; elegido?: boolean }

export type OpcionesConsulta = {
  tarea: Tarea
  peticion: PeticionIA
  // Se llama antes de la primera consulta pagada del día. Devuelve true si Miky acepta.
  confirmarPago: (p: PedidoDePago) => Promise<boolean>
  ahora?: Date
  crear?: (c: ConfigProveedor) => ConectorIA // para las pruebas
  soloProveedor?: IdProveedor // para la prueba de calidad de un proveedor concreto
  // Miky ya aprobó este gasto en la pantalla (con su costo estimado): no se vuelve a preguntar.
  // No cuenta como el "sí" del día para otras consultas. Los topes se respetan igual.
  yaConfirmado?: boolean
}

export type ResultadoConsulta = RespuestaIA & { proveedor: IdProveedor; dePago: boolean; costoSoles: number }

const ESPERA_SI_SE_AGOTA_MS = 60 * 60 * 1000 // si no dice cuánto esperar, se salta por una hora

export async function consultarIA(o: OpcionesConsulta): Promise<ResultadoConsulta> {
  const ahora = o.ahora ?? new Date()
  const crear = o.crear ?? ((c: ConfigProveedor) => crearConector(c.id, c.clave, c.modelo))
  const conImagenes = o.peticion.mensajes.some((m) => m.imagenes?.length)
  const tokensImagenes = o.peticion.mensajes.flatMap((m) => m.imagenes ?? []).reduce((suma, i) => suma + tokensDeImagen(i.ancho, i.alto), 0)
  const modo = o.soloProveedor ?? (await leerModo())
  const lista = candidatos(await leerProveedores(), modo, { conImagenes, ahora })
  if (lista.length === 0) {
    throw new ErrorIA(
      'clave',
      conImagenes
        ? 'No hay un proveedor configurado que lea fotos (Gemini o Claude). Agrégalo en Ajustes.'
        : 'No hay ningún proveedor de IA listo. Agrega una clave en Ajustes (o espera a que se renueve lo gratis).',
    )
  }

  const textoTotal = o.peticion.sistema + o.peticion.mensajes.map((m) => m.texto).join('')
  let ultimoError: unknown
  for (const config of lista) {
    // Estimación antes de consultar: lo que se envía más lo máximo que puede responder.
    const estimado = { entrada: estimarTokens(textoTotal) + tokensImagenes, salida: o.peticion.maxTokens }
    const gasto = await resumenGasto(ahora)
    const costoEstimadoSoles = aSoles(costoUSD(config.modelo, estimado, config.dePago), gasto.tipoDeCambio)
    const decision: DecisionGasto = decidirGasto(costoEstimadoSoles, config.dePago, gasto)
    if (decision.tipo === 'tope-dia' || decision.tipo === 'tope-mes') {
      ultimoError = new ErrorIA(
        'limite',
        `Esta consulta pasaría tu tope de gasto ${decision.tipo === 'tope-dia' ? 'del día' : 'del mes'} (llevas S/ ${decision.gastado.toFixed(2)} de S/ ${decision.tope.toFixed(2)}). Puedes subirlo en Ajustes.`,
      )
      continue
    }
    if (decision.tipo === 'confirmar' && !o.yaConfirmado) {
      const acepta = await o.confirmarPago({ proveedor: config.id, modelo: config.modelo, costoEstimadoSoles, hoySoles: gasto.hoySoles, topeDiaSoles: gasto.topeDiaSoles, elegido: modo !== 'auto' })
      if (!acepta) throw new ErrorIA('limite', 'No se usó la IA de pago. Puedes intentarlo mañana, cuando se renueve lo gratis.')
      await marcarPagoConfirmado(ahora)
    }

    try {
      const r = await crear(config).generar(o.peticion)
      const costo = costoUSD(config.modelo, r.uso, config.dePago)
      await registrarConsumo({ proveedor: config.id, modelo: config.modelo, tarea: o.tarea, entrada: r.uso.entrada, salida: r.uso.salida, dePago: config.dePago, costoUSD: costo }, ahora)
      return { ...r, proveedor: config.id, dePago: config.dePago, costoSoles: aSoles(costo, gasto.tipoDeCambio) }
    } catch (e) {
      ultimoError = e
      // Si a una cuenta gratis se le acabó el límite, se salta por un rato y se prueba con la siguiente.
      if (e instanceof ErrorIA && e.tipo === 'limite' && !config.dePago) {
        const espera = e.reintentarEnSegundos ? e.reintentarEnSegundos * 1000 : ESPERA_SI_SE_AGOTA_MS
        await db.proveedores.update(config.id, { agotadoHasta: new Date(ahora.getTime() + espera).toISOString() })
        continue
      }
      throw e
    }
  }
  throw ultimoError
}
