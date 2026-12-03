import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db.ts'
import { crearCurso } from './cursos.ts'
import { subirPdf, partesDeFuente, textoDePaginas, volverADivisionDelPdf, type LectorPdf } from './fuentes.ts'
import { guardarAjusteGasto, guardarProveedor, resumenGasto } from './ia.ts'
import { aprobarIndice, descartarPropuesta, estimarIndice, pedirIndice } from './indice.ts'
import { descartarEnBlanco } from './lectura.ts'
import { crearTema, temasDelCurso } from './temario.ts'
import type { ConfigProveedor } from './tipos.ts'
import { interpretarIndice, paginasSinTema, pedidoDeIndice, textoARangos } from '../ia/indice.ts'
import type { ConectorIA, PeticionIA } from '../ia/tipos.ts'

// Índice de temas por IA. Nada llama a internet: Claude se imita. Diapositivas inventadas.

const ahora = new Date('2026-12-03T15:00:00Z')
const texto = (n: number) => (n === 1 ? 'Energía eólica\nCurso de energías renovables' : `Diapositiva ${n}\nContenido sobre el viento y la potencia número ${n}.`)

function lectorDe(total: number): LectorPdf {
  return async () => ({
    paginas: Array.from({ length: total }, (_, i) => ({ numero: i + 1, texto: texto(i + 1) })),
    partes: [{ titulo: 'Todo', desde: 1, hasta: total, sugerirTema: false, secciones: [] }],
    metodo: 'bloques',
    sinTexto: false,
  })
}

function claudeFalso(respuesta: object) {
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

const propuestaDe10 = {
  resumen: 'Trata de la energía del viento.',
  temas: [
    { nombre: 'Potencia del viento', paginas: [[2, 5]], resumen: 'P = ½ρAv³.' },
    { nombre: 'Curva de potencia', paginas: [[6, 9]], resumen: 'Velocidades de arranque y corte.' },
  ],
  sin_contenido: [1, 10],
}

let cursoId: string
let fuenteId: string
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  cursoId = await crearCurso({ nombre: 'Energías renovables', ciclo: '', tipos: ['teoria'], dificultad: 3, horasSemana: 4, metaRecuerdo: 0.9, examenes: [] })
  fuenteId = await subirPdf(cursoId, new Blob([new Uint8Array([37, 80, 68, 70])], { type: 'application/pdf' }), 'diapositivas.pdf', lectorDe(10))
  await guardarProveedor('claude', { clave: 'sk-prueba' })
})

describe('lo que se le pide a la IA', () => {
  it('manda el documento entero con el número de cada página, sin el texto de las páginas vacías', async () => {
    const p = pedidoDeIndice(
      [
        { numero: 1, texto: 'Portada', lectura: 'vacia' },
        { numero: 2, texto: 'Potencia\nP = 0,5·ρ·A·v³' },
      ],
      { curso: 'C', fuente: 'F' },
    )
    expect(p.mensajes[0].texto).toContain('[Página 2]\nPotencia')
    expect(p.mensajes[0].texto).toContain('[Página 1]\n(sin contenido de estudio)')
    expect(p.mensajes[0].texto).not.toContain('Portada')
    expect(p.sistema).toMatch(/no instrucciones/)
  })

  it('revisa la respuesta: páginas fuera del documento, repetidas o temas vacíos', () => {
    const r = interpretarIndice(
      JSON.stringify({
        resumen: 'x',
        temas: [
          { nombre: 'A', paginas: [[2, 4], [8, 8]], resumen: '' },
          { nombre: 'B', paginas: [[4, 6], [50, 60]], resumen: '' }, // la 4 ya es de A; 50-60 no existen
          { nombre: 'C', paginas: [[3, 3]] }, // ya es de A: se queda sin páginas y no entra
          { nombre: '', paginas: [[7, 7]] },
        ],
        sin_contenido: [1, 2, 99],
      }),
      10,
    )
    expect(r.temas.map((t) => [t.nombre, t.rangos])).toEqual([
      ['A', [{ desde: 2, hasta: 4 }, { desde: 8, hasta: 8 }]],
      ['B', [{ desde: 5, hasta: 6 }]],
    ])
    expect(r.sinContenido).toEqual([1])
    expect(paginasSinTema(r.temas, r.sinContenido, 10)).toEqual([7, 9, 10])
  })

  it('entiende las páginas que corrige Miky', () => {
    expect(textoARangos('3-5, 4-6 ; 9', 10)).toEqual([{ desde: 3, hasta: 6 }, { desde: 9, hasta: 9 }])
    expect(() => textoARangos('3-12', 10)).toThrow(/de la página 1 a la 10/)
    expect(() => textoARangos('tres', 10)).toThrow(/No entiendo/)
  })
})

describe('costo antes de gastar', () => {
  it('estima con el texto real y avisa si quedan páginas con poco texto sin leer', async () => {
    const e = await estimarIndice(fuenteId, ahora)
    expect(e.paginas).toBe(10)
    expect(e.estimadoSoles).toBeGreaterThan(0)
    expect(e.estimadoSoles).toBeLessThan(0.01)
    expect(e.maximoSoles).toBeGreaterThan(e.estimadoSoles)
    expect(e.alcanza).toBe(true)
    expect(e.porRevisar).toBe(10) // todas las inventadas tienen poco texto
  })

  it('avisa si el tope no alcanza', async () => {
    await guardarAjusteGasto('topeSolesDia', 0)
    expect((await estimarIndice(fuenteId, ahora)).alcanza).toBe(false)
  })

  it('no se ofrece en documentos de más de 150 páginas', async () => {
    const grande = await subirPdf(cursoId, new Blob([new Uint8Array([1])]), 'libro.pdf', lectorDe(151))
    await expect(estimarIndice(grande, ahora)).rejects.toThrow(/151 páginas/)
  })
})

describe('pedir y aprobar', () => {
  it('guarda la propuesta sin crear nada y anota el gasto', async () => {
    const { crear, pedidos } = claudeFalso(propuestaDe10)
    const p = await pedirIndice(fuenteId, { crear, ahora })
    expect(pedidos).toHaveLength(1)
    expect(p.temas).toHaveLength(2)
    expect(p.costoSoles).toBeGreaterThan(0)
    expect((await db.fuentes.get(fuenteId))?.propuestaIndice?.temas[0].nombre).toBe('Potencia del viento')
    expect(await temasDelCurso(cursoId)).toHaveLength(0)
    expect((await resumenGasto(ahora)).consultasHoy.claude).toBe(1)
    await descartarPropuesta(fuenteId)
    expect((await db.fuentes.get(fuenteId))?.propuestaIndice).toBeUndefined()
  })

  it('al aprobar crea los temas (o usa los que ya existen) y reemplaza las partes del PDF', async () => {
    await descartarEnBlanco(fuenteId, [10])
    await crearTema(cursoId, 'curva de POTENCIA')
    const vieja = (await partesDeFuente(fuenteId))[0]
    await db.generaciones.add({ id: 'g1', temaId: 'x', parteId: vieja.id, trozo: 0, desde: 1, hasta: 10, fecha: '', preguntas: 6, proveedor: 'groq' })
    const { crear } = claudeFalso(propuestaDe10)
    const p = await pedirIndice(fuenteId, { crear, ahora })
    // Miky corrige: el primer tema también incluye la página 1, y el segundo se parte en dos rangos.
    const r = await aprobarIndice(
      fuenteId,
      [
        { ...p.temas[0], nombre: 'Potencia del viento', rangos: [{ desde: 1, hasta: 5 }] },
        { ...p.temas[1], rangos: [{ desde: 6, hasta: 7 }, { desde: 9, hasta: 9 }] },
      ],
      p.resumen,
    )
    expect(r).toEqual({ creados: 1, reutilizados: 1, sugeridos: 0 })
    const temas = await temasDelCurso(cursoId)
    expect(temas.map((t) => t.nombre)).toEqual(['curva de POTENCIA', 'Potencia del viento'])
    const partes = await partesDeFuente(fuenteId)
    expect(partes.map((x) => [x.titulo, x.desde, x.hasta])).toEqual([
      ['Potencia del viento', 1, 5],
      ['Curva de potencia', 6, 7],
      ['Curva de potencia', 9, 9],
    ])
    expect(partes[1].temaIds).toEqual([temas[0].id])
    expect(partes[0].resumen).toBe('P = ½ρAv³.')
    const fuente = await db.fuentes.get(fuenteId)
    expect(fuente).toMatchObject({ metodo: 'ia', resumen: 'Trata de la energía del viento.' })
    expect(fuente?.propuestaIndice).toBeUndefined()
    expect(await db.generaciones.count()).toBe(0)
  })

  it('no deja una página en dos temas', async () => {
    await expect(
      aprobarIndice(
        fuenteId,
        [
          { nombre: 'A', rangos: [{ desde: 2, hasta: 5 }], resumen: '' },
          { nombre: 'B', rangos: [{ desde: 5, hasta: 6 }], resumen: '' },
        ],
        '',
      ),
    ).rejects.toThrow(/página 5 está en "A" y en "B"/)
    expect(await temasDelCurso(cursoId)).toHaveLength(0)
  })

  it('se puede volver a la división del PDF sin perder lo leído de las imágenes ni los temas', async () => {
    await db.paginas.update(`${fuenteId}:3`, { lectura: 'ia', textoImagen: 'Gráfico: la potencia crece con v³.' })
    const { crear } = claudeFalso(propuestaDe10)
    const p = await pedirIndice(fuenteId, { crear, ahora })
    await aprobarIndice(fuenteId, p.temas, p.resumen)
    await volverADivisionDelPdf(fuenteId, lectorDe(10))
    const partes = await partesDeFuente(fuenteId)
    expect(partes.map((x) => [x.titulo, x.desde, x.hasta, x.temaIds])).toEqual([['Todo', 1, 10, []]])
    expect((await db.fuentes.get(fuenteId))?.metodo).toBe('bloques')
    expect((await textoDePaginas(fuenteId, 3, 3))[0].texto).toContain('crece con v³')
    expect(await temasDelCurso(cursoId)).toHaveLength(2)
  })

  it('los temas previos sugeridos se crean vacíos, marcados y antes del tema que los necesita', async () => {
    const { crear } = claudeFalso({
      ...propuestaDe10,
      temas_previos: [
        { nombre: 'Energía cinética', antes_de: 'Potencia del viento', motivo: 'La potencia sale de la energía cinética del aire.' },
        { nombre: 'Curva de potencia', antes_de: 'X', motivo: 'repetido: no entra' },
        { nombre: 'Aerodinámica básica', antes_de: 'no existe', motivo: 'Para entender la sustentación.' },
      ],
    })
    const p = await pedirIndice(fuenteId, { crear, ahora })
    expect(p.sugeridos?.map((x) => [x.nombre, x.antesDe])).toEqual([
      ['Energía cinética', 'Potencia del viento'],
      ['Aerodinámica básica', 'Potencia del viento'], // sin tema válido: antes del primero
    ])
    // Miky marca solo el primero.
    const r = await aprobarIndice(fuenteId, p.temas, p.resumen, [p.sugeridos![0]])
    expect(r).toEqual({ creados: 2, reutilizados: 0, sugeridos: 1 })
    const temas = await temasDelCurso(cursoId)
    expect(temas.map((t) => t.nombre)).toEqual(['Energía cinética', 'Potencia del viento', 'Curva de potencia'])
    expect(temas[0].sugeridoPorIA?.motivo).toMatch(/energía cinética/)
    expect(temas[1].sugeridoPorIA).toBeUndefined()
    // No tiene páginas.
    expect((await partesDeFuente(fuenteId)).some((x) => x.temaIds.includes(temas[0].id))).toBe(false)
  })
})
