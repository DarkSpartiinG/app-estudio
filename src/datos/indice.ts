import { db, nuevoId } from './db.ts'
import { consultarIA, leerProveedores, resumenGasto, type OpcionesConsulta, type ResumenGasto } from './ia.ts'
import { resumenLectura } from './lectura.ts'
import type { Fuente, Parte, PropuestaIndice, TemaPropuesto, TemaSugerido } from './tipos.ts'
import { interpretarIndice, PAGINAS_MAXIMAS_INDICE, paginasDeRangos, pedidoDeIndice, SALIDA_MAXIMA_INDICE, SALIDA_TIPICA_INDICE, TOKENS_MAXIMOS_INDICE, unirRangos, type PaginaDelDocumento } from '../ia/indice.ts'
import { textoUtil } from '../ia/lectura.ts'
import { aSoles, costoUSD, estimarTokens } from '../ia/precios.ts'
import { ErrorIA } from '../ia/tipos.ts'

// Índice de temas por IA (hito 5b, parte 2): costo antes de gastar, la consulta, y la aprobación
// de Miky, que crea los temas y reemplaza la división en partes de ese PDF.

async function paginasDelDocumento(fuenteId: string): Promise<PaginaDelDocumento[]> {
  const paginas = (await db.paginas.where('fuenteId').equals(fuenteId).toArray()).sort((a, b) => a.numero - b.numero)
  return paginas.map((p) => ({ numero: p.numero, texto: textoUtil(p), lectura: p.lectura }))
}

async function datosDelPedido(fuenteId: string) {
  const fuente = await db.fuentes.get(fuenteId)
  if (!fuente || fuente.tipo !== 'pdf') throw new Error('La fuente no existe.')
  if (fuente.paginas > PAGINAS_MAXIMAS_INDICE) {
    throw new ErrorIA('respuesta', `Este PDF tiene ${fuente.paginas} páginas. El índice por IA es para documentos de hasta ${PAGINAS_MAXIMAS_INDICE}; en los más grandes se usan sus capítulos.`)
  }
  const curso = (await db.cursos.get(fuente.cursoId))?.nombre ?? ''
  const pedido = pedidoDeIndice(await paginasDelDocumento(fuenteId), { curso, fuente: fuente.nombre })
  const entrada = estimarTokens(pedido.sistema + pedido.mensajes[0].texto)
  if (entrada > TOKENS_MAXIMOS_INDICE) {
    throw new ErrorIA('respuesta', `Este documento tiene demasiado texto para armar el índice en una sola consulta (unos ${Math.round(entrada / 1000)} mil tokens). Se seguirán usando sus capítulos.`)
  }
  return { fuente, pedido, entrada }
}

export type EstimacionIndice = {
  paginas: number
  tokensEntrada: number
  estimadoSoles: number
  maximoSoles: number
  gasto: ResumenGasto
  alcanza: boolean // si el máximo entra en los topes del día y del mes
  porRevisar: number // páginas con poco texto que todavía no se leyeron
  modelo: string
}

export async function estimarIndice(fuenteId: string, ahora = new Date()): Promise<EstimacionIndice> {
  const claude = (await leerProveedores()).find((p) => p.id === 'claude' && p.clave)
  if (!claude) throw new ErrorIA('clave', 'Para armar el índice hace falta la clave de Claude. Agrégala en Ajustes.')
  const { fuente, entrada } = await datosDelPedido(fuenteId)
  const gasto = await resumenGasto(ahora)
  const estimadoSoles = aSoles(costoUSD(claude.modelo, { entrada, salida: SALIDA_TIPICA_INDICE }, true), gasto.tipoDeCambio)
  const maximoSoles = aSoles(costoUSD(claude.modelo, { entrada, salida: SALIDA_MAXIMA_INDICE }, true), gasto.tipoDeCambio)
  return {
    paginas: fuente.paginas,
    tokensEntrada: entrada,
    estimadoSoles,
    maximoSoles,
    gasto,
    alcanza: gasto.hoySoles + maximoSoles <= gasto.topeDiaSoles && gasto.mesSoles + maximoSoles <= gasto.topeMesSoles,
    porRevisar: (await resumenLectura(fuenteId)).porRevisar,
    modelo: claude.modelo,
  }
}

// Si el PDF se trabaja por capítulos (asignados a mano a los temas) en vez de con el índice por IA:
// los de más de 150 páginas, y los que tienen demasiado texto para una sola consulta.
export async function seUsaPorCapitulos(fuente: Fuente): Promise<boolean> {
  if (fuente.tipo !== 'pdf' || !fuente.metodo || fuente.metodo === 'ia') return false
  if (fuente.paginas > PAGINAS_MAXIMAS_INDICE) return true
  const texto = (await paginasDelDocumento(fuente.id)).map((p) => p.texto).join('\n')
  return estimarTokens(texto) > TOKENS_MAXIMOS_INDICE
}

// Pide el índice a Claude y lo guarda como propuesta (todavía no crea nada).
export async function pedirIndice(fuenteId: string, opciones: Pick<OpcionesConsulta, 'ahora' | 'crear'> = {}): Promise<PropuestaIndice> {
  const { fuente, pedido } = await datosDelPedido(fuenteId)
  const ahora = opciones.ahora ?? new Date()
  const consulta = await consultarIA({
    tarea: 'indice',
    soloProveedor: 'claude',
    peticion: pedido,
    // Miky aprobó este gasto al ver el costo estimado; los topes se revisan igual.
    yaConfirmado: true,
    confirmarPago: async () => true,
    ahora,
    crear: opciones.crear,
  })
  const propuesta: PropuestaIndice = { ...interpretarIndice(consulta.texto, fuente.paginas), fecha: ahora.toISOString(), costoSoles: consulta.costoSoles }
  await db.fuentes.update(fuenteId, { propuestaIndice: propuesta })
  return propuesta
}

export async function descartarPropuesta(fuenteId: string): Promise<void> {
  await db.fuentes.update(fuenteId, { propuestaIndice: undefined })
}

const normalizar = (s: string) => s.trim().toLocaleLowerCase('es').normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ')

export type ResultadoAprobacion = { creados: number; reutilizados: number; sugeridos: number }

// Miky aprueba el índice (con sus cambios): se crea un tema por cada uno (o se usa el que ya exista
// con el mismo nombre en el curso) y las partes de este PDF pasan a ser los temas del índice.
// Las preguntas y los temas que ya existían no se tocan. Los temas previos sugeridos que Miky marcó se
// crean vacíos (sin páginas), marcados "sugerido por IA", justo antes del tema que los necesita.
export async function aprobarIndice(fuenteId: string, temas: TemaPropuesto[], resumen: string, sugeridos: TemaSugerido[] = [], ahora = new Date()): Promise<ResultadoAprobacion> {
  const fuente = await db.fuentes.get(fuenteId)
  if (!fuente) throw new Error('La fuente no existe.')
  if (temas.length === 0) throw new Error('Deja marcado al menos un tema.')
  const dueno = new Map<number, string>()
  for (const t of temas) {
    if (!t.nombre.trim()) throw new Error('Hay un tema sin nombre.')
    if (t.rangos.length === 0) throw new Error(`"${t.nombre}" no tiene páginas.`)
    for (const n of paginasDeRangos(t.rangos)) {
      if (n < 1 || n > fuente.paginas) throw new Error(`"${t.nombre}" tiene la página ${n}, pero el documento va de la 1 a la ${fuente.paginas}.`)
      const otro = dueno.get(n)
      if (otro && otro !== t.nombre) throw new Error(`La página ${n} está en "${otro}" y en "${t.nombre}". Déjala en uno solo.`)
      dueno.set(n, t.nombre)
    }
  }

  for (const s of sugeridos) if (!s.nombre.trim()) throw new Error('Hay un tema sugerido sin nombre.')
  let creados = 0
  let reutilizados = 0
  let nuevosSugeridos = 0
  await db.transaction('rw', [db.fuentes, db.partes, db.temas, db.generaciones], async () => {
    const existentes = await db.temas.where('cursoId').equals(fuente.cursoId).toArray()
    let orden = existentes.length
    const porNombre = new Map(existentes.map((t) => [normalizar(t.nombre), t.id]))
    const viejas = await db.partes.where('fuenteId').equals(fuenteId).primaryKeys()
    // Lo generado con las partes viejas ya no sirve para saber qué falta (las partes cambian).
    await db.generaciones.where('parteId').anyOf(viejas).delete()
    await db.partes.bulkDelete(viejas)
    const nuevas: Parte[] = []
    const pendientes = [...sugeridos]
    const crearSugeridos = async (lista: TemaSugerido[]) => {
      for (const sug of lista) {
        const nombre = sug.nombre.trim()
        if (porNombre.has(normalizar(nombre))) continue // ya existe: no se duplica
        const id = nuevoId()
        await db.temas.add({ id, cursoId: fuente.cursoId, nombre, orden: orden++, enfoque: 'entender', creado: ahora.toISOString(), sugeridoPorIA: { motivo: sug.motivo.trim() } })
        porNombre.set(normalizar(nombre), id)
        nuevosSugeridos++
      }
    }
    for (const t of temas) {
      const nombre = t.nombre.trim()
      const antes = pendientes.filter((sug) => normalizar(sug.antesDe) === normalizar(nombre))
      await crearSugeridos(antes)
      for (const sug of antes) pendientes.splice(pendientes.indexOf(sug), 1)
      let temaId = porNombre.get(normalizar(nombre))
      if (temaId) reutilizados++
      else {
        temaId = nuevoId()
        await db.temas.add({ id: temaId, cursoId: fuente.cursoId, nombre, orden: orden++, enfoque: 'entender', creado: ahora.toISOString() })
        porNombre.set(normalizar(nombre), temaId)
        creados++
      }
      for (const r of unirRangos(t.rangos)) {
        nuevas.push({
          id: nuevoId(),
          fuenteId,
          cursoId: fuente.cursoId,
          padreId: null,
          titulo: nombre,
          desde: r.desde,
          hasta: r.hasta,
          orden: 0,
          sugerirTema: false,
          temaIds: [temaId],
          resumen: t.resumen.trim() || undefined,
        })
      }
    }
    await crearSugeridos(pendientes) // los que no tenían a qué tema ir, al final
    // Las partes quedan en el orden de las páginas.
    nuevas.sort((a, b) => a.desde - b.desde).forEach((p, i) => (p.orden = i))
    await db.partes.bulkAdd(nuevas)
    await db.fuentes.update(fuenteId, { metodo: 'ia', resumen: resumen.trim() || undefined, propuestaIndice: undefined })
  })
  return { creados, reutilizados, sugeridos: nuevosSugeridos }
}
