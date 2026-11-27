import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from './db.ts'
import { crearCurso } from './cursos.ts'
import { subirPdf } from './fuentes.ts'
import { aprobarPregunta, aprobarTodas, generarPreguntas, pendientesDelTema, piezasDelTema, probarProveedor } from './generar.ts'
import { consultarIA, guardarAjusteGasto, guardarModo, guardarProveedor, leerProveedores, resumenGasto } from './ia.ts'
import { crearRespaldo } from './respaldo.ts'
import { colaDeHoy } from './repaso.ts'
import { crearTema } from './temario.ts'
import type { ConfigProveedor } from './tipos.ts'
import { ErrorIA, type ConectorIA } from '../ia/tipos.ts'
import { armarCola } from '../motor/cola.ts'
import { medidorDeRecuerdo } from '../motor/memoria.ts'

const ahora = new Date('2026-11-27T15:00:00Z') // 10 a. m. en Lima

// Conector falso: responde lo que se le diga y anota lo que recibió. No gasta nada.
function falso(respuestas: Record<string, string | Error>) {
  const llamadas: string[] = []
  const crear = (c: ConfigProveedor): ConectorIA => ({
    proveedor: c.id,
    modelo: c.modelo,
    async generar() {
      llamadas.push(c.id)
      const r = respuestas[c.id]
      if (r instanceof Error) throw r
      return { texto: r ?? '{}', uso: { entrada: 6000, salida: 1500 }, modelo: c.modelo }
    },
  })
  return { crear, llamadas }
}
const peticion = { sistema: 's', mensajes: [{ rol: 'usuario' as const, texto: 'hola' }], maxTokens: 1500 }
const nunca = vi.fn(async () => false)

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  nunca.mockClear()
})

describe('proveedores en este dispositivo', () => {
  it('Claude siempre es de pago; cambiar la clave obliga a repetir la prueba de calidad', async () => {
    await guardarProveedor('claude', { clave: 'sk-1', dePago: false })
    expect((await db.proveedores.get('claude'))!.dePago).toBe(true)
    await db.proveedores.update('claude', { apto: true })
    await guardarProveedor('claude', { dePago: true }) // misma clave: sigue apto
    expect((await db.proveedores.get('claude'))!.apto).toBe(true)
    await guardarProveedor('claude', { clave: 'sk-2' })
    expect((await db.proveedores.get('claude'))!.apto).toBeNull()
  })

  it('rechaza un modelo de otro proveedor', async () => {
    await expect(guardarProveedor('groq', { clave: 'k', modelo: 'claude-haiku-5-5' })).rejects.toThrow(/no es de este proveedor/)
  })

  it('las claves NO viajan en el respaldo', async () => {
    await guardarProveedor('groq', { clave: 'gsk_secreta' })
    const r = await crearRespaldo()
    expect(r.tablas.proveedores).toBeUndefined()
    expect(JSON.stringify(r)).not.toContain('gsk_secreta')
  })
})

describe('consultar la IA', () => {
  it('usa primero lo gratis y no pregunta nada ni cuenta gasto', async () => {
    await guardarProveedor('groq', { clave: 'k' })
    await guardarProveedor('claude', { clave: 'k' })
    const { crear, llamadas } = falso({ groq: 'hola' })
    const r = await consultarIA({ tarea: 'tutor', peticion, confirmarPago: nunca, crear, ahora })
    expect(r).toMatchObject({ texto: 'hola', proveedor: 'groq', costoSoles: 0 })
    expect(llamadas).toEqual(['groq'])
    expect(nunca).not.toHaveBeenCalled()
    expect(await resumenGasto(ahora)).toMatchObject({ hoySoles: 0, consultasHoy: { groq: 1 } })
  })

  it('si se acaba lo gratis, pide permiso antes de usar el de pago; si Miky dice que no, no gasta', async () => {
    await guardarProveedor('groq', { clave: 'k' })
    await guardarProveedor('claude', { clave: 'k' })
    const { crear, llamadas } = falso({ groq: new ErrorIA('limite', 'límite', 600), claude: 'de pago' })
    await expect(consultarIA({ tarea: 'tutor', peticion, confirmarPago: nunca, crear, ahora })).rejects.toThrow(/No se usó la IA de pago/)
    expect(nunca).toHaveBeenCalledOnce()
    expect(llamadas).toEqual(['groq']) // Claude no se llamó
    expect((await db.proveedores.get('groq'))!.agotadoHasta).toBe('2026-11-27T15:10:00.000Z')
    expect((await resumenGasto(ahora)).hoySoles).toBe(0)
  })

  it('si Miky acepta, usa el de pago, registra el gasto en soles y no vuelve a preguntar ese día', async () => {
    await guardarProveedor('claude', { clave: 'k' })
    await guardarAjusteGasto('tipoCambio', 3.4)
    const si = vi.fn(async () => true)
    const { crear } = falso({ claude: 'ok' })
    const r = await consultarIA({ tarea: 'preguntas', peticion, confirmarPago: si, crear, ahora })
    // 6000 × 0,10 + 1500 × 0,50 por millón = US$ 0,00135 → S/ 0,00459
    expect(r.costoSoles).toBeCloseTo(0.00459, 5)
    await consultarIA({ tarea: 'preguntas', peticion, confirmarPago: si, crear, ahora })
    expect(si).toHaveBeenCalledOnce()
    const g = await resumenGasto(ahora)
    expect(g.hoySoles).toBeCloseTo(0.00918, 5)
    expect(g.mesSoles).toBeCloseTo(0.00918, 5)
    expect(g.confirmadoHoy).toBe(true)
    // Al día siguiente vuelve a preguntar.
    expect((await resumenGasto(new Date('2026-11-28T15:00:00Z'))).confirmadoHoy).toBe(false)
  })

  it('no pasa del tope del día', async () => {
    await guardarProveedor('claude', { clave: 'k' })
    await guardarAjusteGasto('topeSolesDia', 0)
    const { crear, llamadas } = falso({ claude: 'ok' })
    await expect(consultarIA({ tarea: 'tutor', peticion, confirmarPago: async () => true, crear, ahora })).rejects.toThrow(/tope de gasto del día/)
    expect(llamadas).toEqual([])
  })

  it('con un proveedor fijo, usa solo ese', async () => {
    await guardarProveedor('groq', { clave: 'k' })
    await guardarProveedor('gemini', { clave: 'k' })
    await guardarModo('gemini')
    const { crear, llamadas } = falso({ groq: 'g', gemini: 'm' })
    await consultarIA({ tarea: 'tutor', peticion, confirmarPago: nunca, crear, ahora })
    expect(llamadas).toEqual(['gemini'])
  })

  it('sin proveedores, lo explica', async () => {
    await expect(consultarIA({ tarea: 'tutor', peticion, confirmarPago: nunca, ahora })).rejects.toThrow(/Agrega una clave en Ajustes/)
  })

  it('una clave rechazada no salta a otro proveedor: avisa', async () => {
    // Los dos son gratis y sin probar: va primero Gemini (orden alfabético), que tiene la clave mala.
    await guardarProveedor('gemini', { clave: 'mala' })
    await guardarProveedor('groq', { clave: 'k' })
    const { crear, llamadas } = falso({ gemini: new ErrorIA('clave', 'Gemini no aceptó la clave.'), groq: 'ok' })
    await expect(consultarIA({ tarea: 'tutor', peticion, confirmarPago: nunca, crear, ahora })).rejects.toThrow(/no aceptó la clave/)
    expect(llamadas).toEqual(['gemini'])
  })
})

// Un libro falso de 12 páginas con un capítulo y dos secciones.
async function preparar() {
  const cursoId = await crearCurso({ nombre: 'Química', ciclo: '', tipos: ['teoria'], dificultad: 3, horasSemana: 4, metaRecuerdo: 0.9, examenes: [] })
  const temaId = await crearTema(cursoId, 'Gases')
  const fuenteId = await subirPdf(cursoId, new Blob(['%PDF']), 'libro.pdf', async () => ({
    paginas: Array.from({ length: 12 }, (_, i) => ({ numero: i + 1, texto: `Contenido de la página ${i + 1}.` })),
    partes: [{ titulo: '5 Gases', desde: 3, hasta: 12, sugerirTema: true, secciones: [
      { titulo: '5.1 Presión', desde: 4, hasta: 7, sugerirTema: false, secciones: [] },
      { titulo: '5.2 Leyes', desde: 8, hasta: 12, sugerirTema: false, secciones: [] },
    ] }],
    metodo: 'indice',
    sinTexto: false,
  }))
  const capitulo = (await db.partes.where('fuenteId').equals(fuenteId).toArray()).find((p) => p.padreId === null)!
  await db.partes.update(capitulo.id, { temaIds: [temaId] })
  await guardarProveedor('groq', { clave: 'k' })
  return { cursoId, temaId }
}

const json = (n: number) => JSON.stringify({ preguntas: Array.from({ length: n }, (_, i) => ({ tipo: 'pregunta', pregunta: `P${i + 1}`, respuesta: `R${i + 1}`, pagina: 5 })) })

describe('crear preguntas desde las fuentes del tema', () => {
  it('usa las secciones del capítulo (y el inicio antes de la primera sección) como piezas', async () => {
    const { temaId } = await preparar()
    const piezas = await piezasDelTema(temaId)
    expect(piezas.map((p) => [p.parte.titulo, p.trozo.desde, p.trozo.hasta])).toEqual([
      ['5 Gases (inicio)', 3, 3],
      ['5.1 Presión', 4, 7],
      ['5.2 Leyes', 8, 12],
    ])
    expect(piezas[1].trozo.texto).toContain('[Página 4]')
  })

  it('crea preguntas "por revisar" con su fuente y páginas, y no repite la misma pieza', async () => {
    const { temaId } = await preparar()
    const pieza = (await piezasDelTema(temaId))[1]
    const { crear } = falso({ groq: json(6) })
    const r = await generarPreguntas(temaId, pieza, { confirmarPago: nunca, crear, ahora })
    expect(r.creadas).toBe(6)
    const pendientes = await pendientesDelTema(temaId)
    expect(pendientes).toHaveLength(6)
    expect(pendientes[0]).toMatchObject({ origen: 'ia', revision: 'pendiente', pregunta: 'P1', origenFuente: { parteId: pieza.parte.id, desde: 5, hasta: 5 } })

    const otraVez = (await piezasDelTema(temaId))[1]
    expect(otraVez.hecha).toBe(true)
    await expect(generarPreguntas(temaId, otraVez, { confirmarPago: nunca, crear, ahora })).rejects.toThrow(/Ya creaste preguntas/)
    await generarPreguntas(temaId, otraVez, { confirmarPago: nunca, crear, ahora, repetir: true })
    expect(await pendientesDelTema(temaId)).toHaveLength(12)
  })

  it('las "por revisar" no entran al repaso hasta aprobarlas; aprobar una o todas', async () => {
    const { temaId } = await preparar()
    const { crear } = falso({ groq: json(3) })
    await generarPreguntas(temaId, (await piezasDelTema(temaId))[1], { confirmarPago: nunca, crear, ahora })
    const [a, b, c] = await pendientesDelTema(temaId)
    // Aunque tuvieran memoria vencida, no entran a la cola mientras estén pendientes.
    const vencida = { ...a.memoria, lastReviewAt: '2026-10-01T15:00:00.000Z', dueAt: '2026-10-05T15:00:00.000Z', state: 2, reps: 1, stability: 3, scheduledDays: 4 }
    const tarjetas = [a, b, c].map((t) => ({ ...t, memoria: vencida }))
    const cursos = await db.cursos.toArray()
    const recuerdoDe = await medidorDeRecuerdo()
    expect(armarCola({ tarjetas, cursos, ahora, topeMinutos: 20, ultimoDiaEstudio: null, recuerdoDe }).hoy).toHaveLength(0)

    await aprobarPregunta(a.id)
    expect((await db.tarjetas.get(a.id))!.revision).toBeUndefined()
    expect(await aprobarTodas(temaId)).toBe(2)
    expect(await pendientesDelTema(temaId)).toHaveLength(0)
    await expect(colaDeHoy(ahora)).resolves.toBeTruthy()
  })

  it('la prueba de calidad usa solo el proveedor elegido y pide 3 preguntas', async () => {
    await guardarProveedor('groq', { clave: 'k' })
    await guardarProveedor('gemini', { clave: 'k' })
    const { crear, llamadas } = falso({ groq: json(3), gemini: json(3) })
    const r = await probarProveedor('gemini', { confirmarPago: nunca, crear, ahora })
    expect(r.preguntas).toHaveLength(3)
    expect(llamadas).toEqual(['gemini'])
    expect((await db.consumos.toArray())[0].tarea).toBe('prueba')
  })
})

describe('lista de proveedores', () => {
  it('se leen tal como se guardaron', async () => {
    await guardarProveedor('gemini', { clave: ' k ', dePago: false })
    expect(await leerProveedores()).toEqual([expect.objectContaining({ id: 'gemini', clave: 'k', modelo: 'gemini-3.5-flash-lite', dePago: false, apto: null })])
  })
})
