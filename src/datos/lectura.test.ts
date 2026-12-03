import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db.ts'
import { crearCurso } from './cursos.ts'
import { subirPdf, textoDeParte, partesDeFuente, type LectorPdf } from './fuentes.ts'
import { guardarAjusteGasto, guardarProveedor, resumenGasto } from './ia.ts'
import { blobABase64, descartarEnBlanco, estimarLectura, leerPaginasConIA, omitirPaginas, paginasPorRevisar, resumenLectura, volverARevisar, type ImagenALeer } from './lectura.ts'
import type { ConfigProveedor } from './tipos.ts'
import { ErrorIA, type ConectorIA, type PeticionIA } from '../ia/tipos.ts'

// Lectura de páginas con poco texto. Nada llama a internet: Claude se imita.

const ahora = new Date('2026-12-03T15:00:00Z')
const largo = 'Texto de contenido con bastante explicación sobre la potencia del viento y el rotor. '.repeat(3)

// Diapositivas de prueba (inventadas): 1 portada, 2 y 4 con solo el título, 3 con texto de sobra, 5 en blanco.
const lector: LectorPdf = async () => ({
  paginas: [
    { numero: 1, texto: 'Energía eólica' },
    { numero: 2, texto: 'Curva de potencia' },
    { numero: 3, texto: `Potencia del viento\n${largo}` },
    { numero: 4, texto: 'Partes del aerogenerador' },
    { numero: 5, texto: '' },
  ],
  partes: [{ titulo: 'Todo', desde: 1, hasta: 5, sugerirTema: false, secciones: [] }],
  metodo: 'bloques',
  sinTexto: false,
})

function imagen(numero: number, textoPdf = ''): ImagenALeer {
  return { numero, ancho: 1280, alto: 720, textoPdf, datos: new Blob([new Uint8Array([255, 216, 255, numero])], { type: 'image/jpeg' }) }
}

// Claude falso: responde según las páginas que le piden y guarda lo que recibió.
function claudeFalso(responder: (paginas: number[]) => object | Error) {
  const pedidos: PeticionIA[] = []
  const crear = (c: ConfigProveedor): ConectorIA => ({
    proveedor: c.id,
    modelo: c.modelo,
    async generar(p) {
      pedidos.push(p)
      const numeros = [...p.mensajes[0].texto.matchAll(/página (\d+)/g)].map((m) => Number(m[1]))
      const r = responder([...new Set(numeros)])
      if (r instanceof Error) throw r
      return { texto: JSON.stringify(r), uso: { entrada: 7000, salida: 1500 }, modelo: c.modelo }
    },
  })
  return { crear, pedidos }
}

let fuenteId: string
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  const curso = await crearCurso({ nombre: 'Energías renovables', ciclo: '', tipos: ['teoria'], dificultad: 3, horasSemana: 4, metaRecuerdo: 0.9, examenes: [] })
  fuenteId = await subirPdf(curso, new Blob([new Uint8Array([37, 80, 68, 70])], { type: 'application/pdf' }), 'diapositivas.pdf', lector)
  await guardarProveedor('claude', { clave: 'sk-prueba' })
})

describe('páginas con poco texto', () => {
  it('encuentra las que casi solo tienen título y no las que tienen texto de sobra', async () => {
    expect((await paginasPorRevisar(fuenteId)).map((p) => p.numero)).toEqual([1, 2, 4, 5])
    expect(await resumenLectura(fuenteId)).toEqual({ porRevisar: 4, leidas: 0, vacias: 0, omitidas: 0 })
  })

  it('las en blanco y las desmarcadas salen de la lista; se pueden volver a poner', async () => {
    await descartarEnBlanco(fuenteId, [5])
    await omitirPaginas(fuenteId, [1])
    expect((await paginasPorRevisar(fuenteId)).map((p) => p.numero)).toEqual([2, 4])
    expect(await resumenLectura(fuenteId)).toMatchObject({ porRevisar: 2, vacias: 1, omitidas: 1 })
    // La omitida conserva su texto del PDF; la vacía no se manda a la IA.
    const texto = await textoDeParte((await partesDeFuente(fuenteId))[0].id)
    expect(texto.find((p) => p.numero === 1)?.texto).toBe('Energía eólica')
    expect(texto.find((p) => p.numero === 5)).toMatchObject({ texto: '', lectura: 'vacia' })
    await volverARevisar(fuenteId)
    expect((await paginasPorRevisar(fuenteId)).map((p) => p.numero)).toEqual([1, 2, 4, 5])
  })
})

describe('costo antes de gastar', () => {
  it('mide las imágenes de verdad y compara con los topes', async () => {
    const e = await estimarLectura([imagen(1), imagen(2), imagen(4)], { curso: 'C', fuente: 'F' }, ahora)
    expect(e).toMatchObject({ paginas: 3, tandas: 1, tandasQueEntran: 1, modelo: 'claude-haiku-5-5' })
    // 3 imágenes de 1280×720 = 3 × 1229 tokens. Unos S/ 0,004 normalmente; el máximo cuenta toda la salida permitida.
    expect(e.estimadoSoles).toBeGreaterThan(0.001)
    expect(e.estimadoSoles).toBeLessThan(0.01)
    expect(e.maximoSoles).toBeGreaterThan(e.estimadoSoles)
  })

  it('avisa cuántas consultas entran si el tope no alcanza', async () => {
    await guardarAjusteGasto('topeSolesDia', 0.01)
    const doce = Array.from({ length: 12 }, (_, i) => imagen(i + 1))
    const e = await estimarLectura(doce, { curso: 'C', fuente: 'F' }, ahora)
    expect(e.tandas).toBe(3)
    expect(e.tandasQueEntran).toBeLessThan(3)
  })

  it('sin clave de Claude, lo dice', async () => {
    await db.proveedores.clear()
    await expect(estimarLectura([imagen(1)], { curso: 'C', fuente: 'F' }, ahora)).rejects.toThrow(/clave de Claude/)
  })
})

describe('leer con Claude', () => {
  it('guarda lo leído, descarta lo que no tiene contenido y lo suma al texto de la página', async () => {
    const { crear, pedidos } = claudeFalso((ns) => ({
      paginas: ns.map((n) => (n === 1 ? { pagina: 1, vacia: true, texto: '' } : { pagina: n, vacia: false, texto: `Diagrama de la página ${n}: la potencia crece con v³.` })),
    }))
    const r = await leerPaginasConIA(fuenteId, [imagen(1), imagen(2), imagen(4)], { crear, ahora })
    expect(r).toMatchObject({ leidas: 2, vacias: 1, sinRespuesta: 0 })
    expect(r.error).toBeUndefined()
    expect(pedidos).toHaveLength(1)
    expect(pedidos[0].mensajes[0].imagenes).toHaveLength(3)
    expect(pedidos[0].mensajes[0].imagenes![0]).toMatchObject({ mime: 'image/jpeg', ancho: 1280, alto: 720 })

    const texto = await textoDeParte((await partesDeFuente(fuenteId))[0].id)
    expect(texto.find((p) => p.numero === 2)!.texto).toContain('Curva de potencia')
    expect(texto.find((p) => p.numero === 2)!.texto).toContain('Contenido leído de la imagen')
    expect(texto.find((p) => p.numero === 2)!.texto).toContain('crece con v³')
    expect(texto.find((p) => p.numero === 1)).toMatchObject({ texto: '', lectura: 'vacia' })
    expect(await resumenLectura(fuenteId)).toMatchObject({ porRevisar: 1, leidas: 2, vacias: 1 })
  })

  it('el gasto aprobado en pantalla no cuenta como el "sí" del día para otras consultas, pero sí se anota', async () => {
    const { crear } = claudeFalso((ns) => ({ paginas: ns.map((n) => ({ pagina: n, vacia: false, texto: 'algo' })) }))
    await leerPaginasConIA(fuenteId, [imagen(2)], { crear, ahora })
    const g = await resumenGasto(ahora)
    expect(g.confirmadoHoy).toBe(false)
    expect(g.hoySoles).toBeGreaterThan(0)
    expect(g.consultasHoy.claude).toBe(1)
  })

  it('va de 5 en 5; si una consulta falla, lo ya leído queda guardado y el resto sigue en la lista', async () => {
    let llamada = 0
    const { crear, pedidos } = claudeFalso((ns) => {
      llamada++
      if (llamada === 2) return new ErrorIA('red', 'No se pudo conectar con Claude.')
      return { paginas: ns.map((n) => ({ pagina: n, vacia: false, texto: 'leído' })) }
    })
    const seis = [1, 2, 3, 4, 5, 6].map((n) => imagen(n))
    const r = await leerPaginasConIA(fuenteId, seis, { crear, ahora })
    expect(pedidos).toHaveLength(2)
    expect(r.leidas).toBe(5)
    expect(r.sinRespuesta).toBe(1)
    expect(r.error).toMatch(/No se pudo conectar/)
  })

  it('respeta el tope del día aunque el gasto ya esté aprobado', async () => {
    await guardarAjusteGasto('topeSolesDia', 0)
    const { crear, pedidos } = claudeFalso(() => ({ paginas: [] }))
    const r = await leerPaginasConIA(fuenteId, [imagen(2)], { crear, ahora })
    expect(pedidos).toHaveLength(0)
    expect(r.error).toMatch(/tope de gasto del día/)
    expect(r.sinRespuesta).toBe(1)
  })

  it('ignora páginas que no se pidieron y deja sin leer las que faltan', async () => {
    const { crear } = claudeFalso(() => ({ paginas: [{ pagina: 2, vacia: false, texto: 'ok' }, { pagina: 99, vacia: false, texto: 'intruso' }] }))
    const r = await leerPaginasConIA(fuenteId, [imagen(2), imagen(4)], { crear, ahora })
    expect(r).toMatchObject({ leidas: 1, sinRespuesta: 1 })
    expect((await paginasPorRevisar(fuenteId)).map((p) => p.numero)).toContain(4)
  })
})

it('pasa una imagen a base64', async () => {
  expect(await blobABase64(new Blob([new Uint8Array([104, 111, 108, 97])]))).toBe('aG9sYQ==')
})
