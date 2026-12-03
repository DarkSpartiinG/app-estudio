import { db } from './db.ts'
import { consultarIA, leerProveedores, resumenGasto, type OpcionesConsulta, type ResumenGasto } from './ia.ts'
import type { PaginaFuente } from './tipos.ts'
import {
  enTandas,
  interpretarLectura,
  PAGINAS_POR_REVISION,
  pedidoDeLectura,
  SALIDA_TIPICA_POR_PAGINA,
  salidaMaximaDeTanda,
  tienePocoTexto,
} from '../ia/lectura.ts'
import { aSoles, costoUSD, estimarTokens, tokensDeImagen } from '../ia/precios.ts'
import { ErrorIA, textoDeError } from '../ia/tipos.ts'

// Páginas con poco texto: cuáles revisar, cuánto costaría leerlas y la lectura por tandas con Claude.
// Decisiones de Miky (3 de diciembre de 2026): las lee Claude Haiku 5.5; antes se muestra la lista
// con todas marcadas, Miky desmarca las que no quiere y ve el costo estimado antes de gastar.

const paginasDe = async (fuenteId: string) => (await db.paginas.where('fuenteId').equals(fuenteId).toArray()).sort((a, b) => a.numero - b.numero)

export type ResumenLectura = { porRevisar: number; leidas: number; vacias: number; omitidas: number }

export async function resumenLectura(fuenteId: string): Promise<ResumenLectura> {
  const r: ResumenLectura = { porRevisar: 0, leidas: 0, vacias: 0, omitidas: 0 }
  for (const p of await paginasDe(fuenteId)) {
    if (p.lectura === 'ia') r.leidas++
    else if (p.lectura === 'vacia') r.vacias++
    else if (p.lectura === 'omitida') r.omitidas++
    else if (tienePocoTexto(p.texto)) r.porRevisar++
  }
  return r
}

// Las siguientes páginas con poco texto que todavía no se decidieron (de a PAGINAS_POR_REVISION).
export async function paginasPorRevisar(fuenteId: string, maximo = PAGINAS_POR_REVISION): Promise<PaginaFuente[]> {
  return (await paginasDe(fuenteId)).filter((p) => !p.lectura && tienePocoTexto(p.texto)).slice(0, maximo)
}

async function marcar(fuenteId: string, numeros: number[], cambio: Partial<PaginaFuente>) {
  await db.paginas.bulkUpdate(numeros.map((n) => ({ key: `${fuenteId}:${n}`, changes: cambio })))
}

// Páginas en blanco (lo detecta el dispositivo): se descartan sin gastar.
export const descartarEnBlanco = (fuenteId: string, numeros: number[]) => marcar(fuenteId, numeros, { lectura: 'vacia', textoImagen: undefined })
// Páginas que Miky desmarcó: se usan solo con su texto del PDF y no vuelven a la lista.
export const omitirPaginas = (fuenteId: string, numeros: number[]) => marcar(fuenteId, numeros, { lectura: 'omitida', textoImagen: undefined })

// Vuelve a poner en la lista las páginas omitidas y las vacías (por si Miky cambia de idea).
export async function volverARevisar(fuenteId: string): Promise<void> {
  const numeros = (await paginasDe(fuenteId)).filter((p) => p.lectura === 'omitida' || p.lectura === 'vacia').map((p) => p.numero)
  await marcar(fuenteId, numeros, { lectura: undefined, textoImagen: undefined })
}

export type MedidaImagen = { numero: number; ancho: number; alto: number; textoPdf: string }

export type EstimacionLectura = {
  paginas: number
  tandas: number
  estimadoSoles: number // con una respuesta de largo normal
  maximoSoles: number // si cada respuesta usara todo lo permitido (lo que se compara con los topes)
  gasto: ResumenGasto
  // Si no alcanza todo, cuántas tandas entran hoy dentro de los topes (por el máximo).
  tandasQueEntran: number
  modelo: string
}

// Costo de leer estas páginas con la clave de Claude guardada. Las imágenes se miden de verdad
// (ancho × alto / 750 tokens cada una), así el costo es el de estas páginas y no un promedio.
export async function estimarLectura(medidas: MedidaImagen[], datos: { curso: string; fuente: string }, ahora = new Date()): Promise<EstimacionLectura> {
  const claude = (await leerProveedores()).find((p) => p.id === 'claude' && p.clave)
  if (!claude) throw new ErrorIA('clave', 'Para leer las imágenes hace falta la clave de Claude. Agrégala en Ajustes.')
  const gasto = await resumenGasto(ahora)
  let estimadoUSD = 0
  let maximoUSD = 0
  let acumulado = 0
  let tandasQueEntran = 0
  const tandas = enTandas(medidas)
  for (const tanda of tandas) {
    // El texto del pedido se mide armándolo igual que al enviarlo (sin las imágenes).
    const pedido = pedidoDeLectura(tanda.map((m) => ({ numero: m.numero, textoPdf: m.textoPdf, imagen: { mime: 'image/jpeg', base64: '' } })), datos)
    const entrada = estimarTokens(pedido.sistema + pedido.mensajes[0].texto) + tanda.reduce((s, m) => s + tokensDeImagen(m.ancho, m.alto), 0)
    estimadoUSD += costoUSD(claude.modelo, { entrada, salida: SALIDA_TIPICA_POR_PAGINA * tanda.length }, true)
    const maximo = costoUSD(claude.modelo, { entrada, salida: salidaMaximaDeTanda(tanda.length) }, true)
    maximoUSD += maximo
    acumulado += aSoles(maximo, gasto.tipoDeCambio)
    if (gasto.hoySoles + acumulado <= gasto.topeDiaSoles && gasto.mesSoles + acumulado <= gasto.topeMesSoles) tandasQueEntran++
  }
  return {
    paginas: medidas.length,
    tandas: tandas.length,
    estimadoSoles: aSoles(estimadoUSD, gasto.tipoDeCambio),
    maximoSoles: aSoles(maximoUSD, gasto.tipoDeCambio),
    gasto,
    tandasQueEntran,
    modelo: claude.modelo,
  }
}

export type ImagenALeer = MedidaImagen & { datos: Blob }

export type ResultadoLectura = { leidas: number; vacias: number; sinRespuesta: number; costoSoles: number; error?: string }

// Lee las páginas con Claude, de a 5 por consulta. Cada tanda se guarda apenas llega: si algo falla
// (sin internet, tope del día...), lo ya leído queda guardado y el resto vuelve a la lista.
export async function leerPaginasConIA(
  fuenteId: string,
  imagenes: ImagenALeer[],
  opciones: Pick<OpcionesConsulta, 'ahora' | 'crear'> & { alAvanzar?: (tandasHechas: number, total: number) => void },
): Promise<ResultadoLectura> {
  const fuente = await db.fuentes.get(fuenteId)
  if (!fuente) throw new Error('La fuente no existe.')
  const curso = (await db.cursos.get(fuente.cursoId))?.nombre ?? ''
  const r: ResultadoLectura = { leidas: 0, vacias: 0, sinRespuesta: 0, costoSoles: 0 }
  const tandas = enTandas(imagenes)
  for (const [i, tanda] of tandas.entries()) {
    try {
      const paginas = await Promise.all(
        tanda.map(async (m) => ({ numero: m.numero, textoPdf: m.textoPdf, imagen: { mime: m.datos.type || 'image/jpeg', base64: await blobABase64(m.datos), ancho: m.ancho, alto: m.alto } })),
      )
      const consulta = await consultarIA({
        tarea: 'leer-imagenes',
        soloProveedor: 'claude',
        peticion: pedidoDeLectura(paginas, { curso, fuente: fuente.nombre }),
        // Miky aprobó este gasto al ver el costo estimado; los topes se siguen revisando en cada tanda.
        yaConfirmado: true,
        confirmarPago: async () => true,
        ahora: opciones.ahora,
        crear: opciones.crear,
      })
      r.costoSoles += consulta.costoSoles
      const leidas = interpretarLectura(consulta.texto, tanda.map((m) => m.numero))
      await db.paginas.bulkUpdate(
        leidas.map((p) => ({ key: `${fuenteId}:${p.numero}`, changes: p.vacia ? { lectura: 'vacia', textoImagen: undefined } : { lectura: 'ia', textoImagen: p.texto } })),
      )
      r.vacias += leidas.filter((p) => p.vacia).length
      r.leidas += leidas.filter((p) => !p.vacia).length
      r.sinRespuesta += tanda.length - leidas.length
    } catch (e) {
      r.sinRespuesta += tandas.slice(i).reduce((s, t) => s + t.length, 0)
      r.error = textoDeError(e)
      return r
    }
    opciones.alAvanzar?.(i + 1, tandas.length)
  }
  return r
}

export async function blobABase64(datos: Blob): Promise<string> {
  const bytes = new Uint8Array(await datos.arrayBuffer())
  let binario = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binario)
}
