import type { ConfigProveedor } from '../datos/tipos.ts'
import { costoUSD, infoModelo } from './precios.ts'
import type { IdProveedor } from './tipos.ts'

// Reglas para elegir proveedor y para gastar dinero. No dependen de la pantalla ni de la base
// de datos, para poder probarlas solas.

export type ModoIA = 'auto' | IdProveedor

// Tamaño de una consulta típica (una sección y 6 preguntas), para comparar precios.
const CONSULTA_TIPICA = { entrada: 6000, salida: 1500 }

export function costoTipicoUSD(c: ConfigProveedor): number {
  return infoModelo(c.modelo) ? costoUSD(c.modelo, CONSULTA_TIPICA, c.dePago) : Number.POSITIVE_INFINITY
}

// Proveedores a probar, en orden. En modo automático: "el más barato que funcione bien".
//   1. Solo los que tienen clave, no fallaron la prueba de calidad y (si hay fotos) leen fotos.
//   2. Una cuenta gratis a la que se le acabó el día se salta hasta que se renueve.
//   3. Primero lo gratis; después lo de pago, del más barato al más caro.
//   4. Entre iguales, primero el que ya pasó la prueba de calidad.
export function candidatos(configs: ConfigProveedor[], modo: ModoIA, opciones: { conImagenes: boolean; ahora: Date }): ConfigProveedor[] {
  const sirve = (c: ConfigProveedor) =>
    !!c.clave &&
    c.apto !== false &&
    !!infoModelo(c.modelo) &&
    (!opciones.conImagenes || infoModelo(c.modelo)!.imagenes) &&
    !(c.agotadoHasta && !c.dePago && new Date(c.agotadoHasta) > opciones.ahora)
  if (modo !== 'auto') return configs.filter((c) => c.id === modo && sirve(c))
  return configs
    .filter(sirve)
    .sort((a, b) => costoTipicoUSD(a) - costoTipicoUSD(b) || Number(b.apto === true) - Number(a.apto === true) || a.id.localeCompare(b.id))
}

export type DecisionGasto =
  | { tipo: 'libre' } // no cuesta dinero real
  | { tipo: 'confirmar' } // primera consulta pagada del día: hay que preguntar
  | { tipo: 'seguir' } // ya se confirmó hoy y entra en los topes
  | { tipo: 'tope-dia' | 'tope-mes'; gastado: number; tope: number }

export type EstadoGasto = {
  hoySoles: number
  mesSoles: number
  topeDiaSoles: number
  topeMesSoles: number
  confirmadoHoy: boolean
}

// Antes de cada consulta: ¿se puede hacer, hay que preguntar, o se pasa del tope?
export function decidirGasto(costoEstimadoSoles: number, dePago: boolean, e: EstadoGasto): DecisionGasto {
  if (!dePago || costoEstimadoSoles <= 0) return { tipo: 'libre' }
  if (e.hoySoles + costoEstimadoSoles > e.topeDiaSoles) return { tipo: 'tope-dia', gastado: e.hoySoles, tope: e.topeDiaSoles }
  if (e.mesSoles + costoEstimadoSoles > e.topeMesSoles) return { tipo: 'tope-mes', gastado: e.mesSoles, tope: e.topeMesSoles }
  return e.confirmadoHoy ? { tipo: 'seguir' } : { tipo: 'confirmar' }
}
