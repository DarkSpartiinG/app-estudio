import { beforeEach, describe, expect, it, vi } from 'vitest'
import { borrarPorRevisarViejas, db } from './db.ts'
import { crearCurso } from './cursos.ts'
import { subirPdf } from './fuentes.ts'
import { contextoDeFuente, generarPreguntas, generarPreguntasSinFuentes, LETRAS_MAXIMAS_DOCUMENTO, pendientesDelTema, piezasDelTema, yaGeneradoSinFuentes } from './generar.ts'
import { guardarProveedor } from './ia.ts'
import { crearTema } from './temario.ts'
import type { ConfigProveedor } from './tipos.ts'
import type { ConectorIA, PeticionIA } from '../ia/tipos.ts'

// Preguntas de comprensión con lo añadido por la IA marcado (hito 5b, parte 3). Nada llama a internet.

const ahora = new Date('2026-12-03T15:00:00Z')
const nunca = vi.fn(async () => false)

function falso(respuesta: object) {
  const pedidos: PeticionIA[] = []
  const crear = (c: ConfigProveedor): ConectorIA => ({
    proveedor: c.id,
    modelo: c.modelo,
    async generar(p) {
      pedidos.push(p)
      return { texto: JSON.stringify(respuesta), uso: { entrada: 6000, salida: 1500 }, modelo: c.modelo }
    },
  })
  return { crear, pedidos }
}

async function preparar(letrasPorPagina = 100, total = 10) {
  const cursoId = await crearCurso({ nombre: 'Energías renovables', ciclo: '', tipos: ['teoria'], dificultad: 3, horasSemana: 4, metaRecuerdo: 0.9, examenes: [] })
  const temaId = await crearTema(cursoId, 'Potencia del viento')
  const fuenteId = await subirPdf(cursoId, new Blob(['%PDF']), 'diapositivas.pdf', async () => ({
    paginas: Array.from({ length: total }, (_, i) => ({
      numero: i + 1,
      texto: i === 0 ? '' : `Página ${i + 1}: la densidad del aire es 1.225 kg/m³. `.padEnd(letrasPorPagina, 'x'),
    })),
    partes: [{ titulo: 'Potencia', desde: 3, hasta: 5, sugerirTema: true, secciones: [] }],
    metodo: 'titulos',
    sinTexto: false,
  }))
  await db.partes.where('fuenteId').equals(fuenteId).modify({ temaIds: [temaId] })
  await guardarProveedor('groq', { clave: 'k' })
  return { cursoId, temaId, fuenteId }
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('contexto del documento', () => {
  it('si es corto, va el documento entero (sin las páginas vacías)', async () => {
    const { fuenteId } = await preparar()
    const c = await contextoDeFuente(fuenteId)
    expect(c?.tipo).toBe('documento')
    expect(c?.texto).toContain('[Página 10]')
    expect(c?.texto).not.toContain('[Página 1]')
  })

  it('si es largo, va el resumen y la lista de partes', async () => {
    const { fuenteId } = await preparar(4000, Math.ceil(LETRAS_MAXIMAS_DOCUMENTO / 4000) + 2)
    await db.fuentes.update(fuenteId, { resumen: 'Resumen hecho por la IA.' })
    const c = await contextoDeFuente(fuenteId)
    expect(c?.tipo).toBe('resumen')
    expect(c?.texto).toContain('Resumen hecho por la IA.')
    expect(c?.texto).toContain('- Potencia (pp. 3–5)')
  })
})

describe('preguntas con lo añadido marcado', () => {
  it('guarda las páginas que relaciona, lo que añadió la IA y los números que no están en las fuentes', async () => {
    const { temaId } = await preparar()
    const { crear, pedidos } = falso({
      preguntas: [
        { tipo: 'pregunta', pregunta: '¿Por qué importa la densidad 1,225?', respuesta: 'Porque la potencia es proporcional a ella.', paginas: [4], agregado_ia: [] },
        {
          tipo: 'relacionar',
          pregunta: '¿Qué pasa con la potencia en la página 9 si el aire es más frío?',
          respuesta: '[IA]El aire frío es más denso[/IA], así que con 1.3 kg/m³ hay más potencia.',
          paginas: [9, 4],
          agregado_ia: ['El aire frío es más denso'],
        },
      ],
    })
    await generarPreguntas(temaId, (await piezasDelTema(temaId))[0], { confirmarPago: nunca, crear, ahora })
    expect(pedidos[0].mensajes[0].texto).toContain('documento completo (10 páginas)')
    expect(pedidos[0].esfuerzo).toBe('medium')
    const [a, b] = await pendientesDelTema(temaId)
    expect(a.agregadoIA).toBeUndefined() // todo sale de las fuentes: sin etiqueta
    expect(a.origenFuente).toMatchObject({ desde: 4, hasta: 4 })
    expect(b.tipo).toBe('relacionar')
    expect(b.origenFuente).toMatchObject({ desde: 4, hasta: 9, paginas: [4, 9] })
    expect(b.agregadoIA).toEqual({ notas: ['El aire frío es más denso'], datos: ['1.3'] })
  })

  it('un tema sugerido por la IA crea preguntas marcadas como sin fuentes, solo cuando se pide', async () => {
    const { cursoId } = await preparar()
    const sugerido = await crearTema(cursoId, 'Energía cinética')
    await db.temas.update(sugerido, { sugeridoPorIA: { motivo: 'La potencia sale de la energía cinética.' } })
    expect(await piezasDelTema(sugerido)).toEqual([])
    expect(await yaGeneradoSinFuentes(sugerido)).toBe(false)
    const { crear, pedidos } = falso({ preguntas: [{ tipo: 'pregunta', pregunta: '[IA]¿Qué es la energía cinética?[/IA]', respuesta: '[IA]½mv²[/IA]', paginas: [3], agregado_ia: ['Definición'] }] })
    const r = await generarPreguntasSinFuentes(sugerido, { confirmarPago: nunca, crear, ahora })
    expect(r.creadas).toBe(1)
    expect(pedidos[0].mensajes[0].texto).toContain('Temas del curso: Potencia del viento')
    const [t] = await pendientesDelTema(sugerido)
    expect(t.agregadoIA).toMatchObject({ sinFuentes: true, notas: ['Definición'] })
    expect(t.origenFuente).toBeUndefined()
    expect(await yaGeneradoSinFuentes(sugerido)).toBe(true)
  })
})

describe('borrado único de las "por revisar" viejas', () => {
  it('borra solo las pendientes y deja crear otra vez esas partes; las aprobadas se quedan', async () => {
    const { temaId } = await preparar()
    const { crear } = falso({ preguntas: [{ tipo: 'pregunta', pregunta: 'P', respuesta: 'R', paginas: [3] }, { tipo: 'pregunta', pregunta: 'Q', respuesta: 'S', paginas: [3] }] })
    await generarPreguntas(temaId, (await piezasDelTema(temaId))[0], { confirmarPago: nunca, crear, ahora })
    const [aprobada] = await pendientesDelTema(temaId)
    await db.tarjetas.where('id').equals(aprobada.id).modify((t) => {
      delete t.revision
    })
    const manual = await db.tarjetas.count()
    expect(await borrarPorRevisarViejas(db.tarjetas, db.generaciones)).toBe(1)
    expect(await db.tarjetas.count()).toBe(manual - 1)
    expect(await db.tarjetas.get(aprobada.id)).toBeDefined()
    expect((await piezasDelTema(temaId))[0].hecha).toBe(false)
  })
})
