import { describe, expect, it } from 'vitest'
import {
  pareceCapitulo,
  partesDesdeIndice,
  partesDesdeTitulos,
  partesEnBloques,
  tamanoCuerpo,
  unirLigaduras,
  type EntradaIndice,
  type PaginaConTitulos,
} from './estructura.ts'
import { leerPdf, type DocumentoPdf } from './leerPdf.ts'

// Datos de ejemplo inventados que imitan la forma de los libros reales (no su contenido).
const e = (titulo: string, pagina: number | null, hijos: EntradaIndice[] = []): EntradaIndice => ({ titulo, pagina, hijos })

describe('partes desde el índice del PDF', () => {
  const indice = [
    e('Portada', 1),
    e('Prefacio', 5),
    e('1 Primer capítulo', 10, [e('1.1 Una sección', 11), e('1.2 Otra sección', 15)]),
    e('2 Segundo capítulo', 20, [e('2.1 Algo', 21)]),
    e('Apéndice A', 30),
  ]

  it('da a cada capítulo y sección su rango de páginas', () => {
    const partes = partesDesdeIndice(indice, 40)
    expect(partes.map((p) => [p.titulo, p.desde, p.hasta])).toEqual([
      ['Portada', 1, 4],
      ['Prefacio', 5, 9],
      ['1 Primer capítulo', 10, 19],
      ['2 Segundo capítulo', 20, 29],
      ['Apéndice A', 30, 40],
    ])
    expect(partes[2].secciones.map((s) => [s.titulo, s.desde, s.hasta])).toEqual([
      ['1.1 Una sección', 11, 14],
      ['1.2 Otra sección', 15, 19],
    ])
  })

  it('sugiere como tema solo lo que parece capítulo', () => {
    expect(partesDesdeIndice(indice, 40).map((p) => p.sugerirTema)).toEqual([false, false, true, true, false])
  })

  it('ordena por página aunque el índice venga desordenado, e ignora entradas sin página', () => {
    const partes = partesDesdeIndice([e('B', 20), e('Roto', null), e('A', 3)], 30)
    expect(partes.map((p) => p.titulo)).toEqual(['Páginas iniciales', 'A', 'B'])
    expect(partes[0]).toMatchObject({ desde: 1, hasta: 2 })
  })

  it('con menos de dos entradas no sirve y devuelve nada', () => {
    expect(partesDesdeIndice([e('Único', 1)], 10)).toEqual([])
  })
})

describe('partes desde los títulos (PDF sin índice)', () => {
  const C = 10 // letra normal
  const pag = (numero: number, grandes: [string, number][]): PaginaConTitulos => ({ numero, grandes: grandes.map(([str, tam]) => ({ str, tam })) })
  const paginas = [
    pag(1, [['TÍTULO DEL LIBRO', 58]]),
    pag(3, [['Contenido', 30], ['CAPÍTULO 1', 20]]), // índice impreso: no es el capítulo
    pag(4, [['CAPÍTULO 3', 20], ['CAPÍTULO 2', 20]]),
    pag(10, [['Química', 29], ['El estudio', 20], ['1', 110], ['www.ejemplo.org', 35]]),
    pag(11, [['1.1', 14], ['Primera sección', 14], ['1.2', 14], ['Segunda', 14]]),
    pag(12, [['1.2 Segunda', 9]]), // encabezado de página: letra chica, se ignora
    pag(14, [['1.3', 14], ['Tercera', 14], ['9.9', 14], ['Otro capítulo', 14]]),
    pag(20, [['Átomos', 29], ['2', 110]]),
    pag(21, [['2.1', 14], ['Teoría', 14]]),
    pag(30, [['3', 110], ['Gases', 29]]),
  ]

  it('detecta capítulos por el número enorme y les pone su título', () => {
    const partes = partesDesdeTitulos(paginas, C, 40)
    expect(partes.map((p) => [p.titulo, p.desde, p.hasta])).toEqual([
      ['Páginas iniciales', 1, 9],
      ['1 Química El estudio', 10, 19],
      ['2 Átomos', 20, 29],
      ['3 Gases', 30, 40],
    ])
    expect(partes.slice(1).every((p) => p.sugerirTema)).toBe(true)
  })

  it('detecta secciones N.M del capítulo, en orden, e ignora encabezados chicos y números ajenos', () => {
    const [, cap1, cap2] = partesDesdeTitulos(paginas, C, 40)
    expect(cap1.secciones.map((s) => [s.titulo, s.desde, s.hasta])).toEqual([
      ['1.1 Primera sección', 11, 11],
      ['1.2 Segunda', 11, 13],
      ['1.3 Tercera', 14, 19],
    ])
    expect(cap2.secciones.map((s) => s.titulo)).toEqual(['2.1 Teoría'])
  })

  it('si no hay números enormes, usa "Capítulo N" cuando es lo más grande de la página', () => {
    const otras = [
      pag(2, [['Contenido', 30], ['Capítulo 1', 20]]), // al lado de algo más grande: índice
      pag(5, [['Capítulo 1', 24], ['Introducción', 22]]),
      pag(15, [['Capítulo 2', 24], ['Métodos', 22]]),
    ]
    expect(partesDesdeTitulos(otras, C, 20).map((p) => [p.titulo, p.desde])).toEqual([
      ['Páginas iniciales', 1],
      ['1 Introducción', 5],
      ['2 Métodos', 15],
    ])
  })

  it('con menos de dos capítulos devuelve nada', () => {
    expect(partesDesdeTitulos([pag(1, [['1', 110]])], C, 10)).toEqual([])
  })
})

describe('otras ayudas', () => {
  it('bloques de 10 páginas', () => {
    expect(partesEnBloques(23).map((p) => p.titulo)).toEqual(['Páginas 1–10', 'Páginas 11–20', 'Páginas 21–23'])
    expect(partesEnBloques(1)[0].titulo).toBe('Página 1')
  })

  it('la letra normal es la que tiene más caracteres', () => {
    expect(tamanoCuerpo(new Map([[9, 100], [10, 5000], [14, 300]]))).toBe(10)
  })

  it('une las letras "fi", "fl", "ff" separadas', () => {
    expect(unirLigaduras('Clasifi cación y refl exión, efi caz')).toBe('Clasificación y reflexión, eficaz')
    expect(unirLigaduras('El fi n')).toBe('El fi n') // "fi" suelto no se toca
  })

  it('reconoce títulos de capítulo', () => {
    for (const t of ['1 Fundamentos', '12. Gases', 'Capítulo 3', 'CAPÍTULO 4 Algo', 'Unidad 2']) expect(pareceCapitulo(t)).toBe(true)
    for (const t of ['Prefacio', 'Apéndice A', 'Contenido breve', 'Glosario']) expect(pareceCapitulo(t)).toBe(false)
  })
})

// Documento de pdf.js falso, para probar leerPdf sin archivos reales.
function docFalso(paginas: { items: { str: string; tam: number; fin?: boolean }[] }[], outline: unknown[] | null = null): DocumentoPdf {
  return {
    numPages: paginas.length,
    getOutline: async () => outline as never,
    getDestination: async (n: string) => [Number(n.split('-')[1]) - 1],
    getPageIndex: async (r: unknown) => r as number,
    getPage: async (n: number) => ({
      getTextContent: async () => ({
        items: paginas[n - 1].items.map((i) => ({ str: i.str, transform: [i.tam, 0, 0, i.tam, 0, 0], hasEOL: i.fin ?? false })),
      }),
    }),
  }
}

describe('leer un PDF', () => {
  const cuerpo = (texto: string) => ({ str: texto, tam: 10, fin: true })

  it('saca el texto de cada página y usa el índice si lo hay', async () => {
    const doc = docFalso(
      [
        { items: [cuerpo('Portada del libro con bastante texto para que no parezca escaneado al leerlo.')] },
        { items: [cuerpo('Capítulo uno: la clasifi cación de la materia y otras cosas importantes del tema.')] },
        { items: [cuerpo('Capítulo dos: más texto suficiente para pasar el mínimo de caracteres por página.')] },
      ],
      [{ title: '1 Materia', dest: 'p-2', items: [] }, { title: '2 Energía', dest: [2], items: [] }],
    )
    const avance: number[] = []
    const r = await leerPdf(doc, (hechas) => avance.push(hechas))
    expect(r.metodo).toBe('indice')
    expect(r.sinTexto).toBe(false)
    expect(r.paginas[1].texto).toContain('clasificación')
    expect(r.partes.map((p) => [p.titulo, p.desde, p.hasta])).toEqual([
      ['Páginas iniciales', 1, 1],
      ['1 Materia', 2, 2],
      ['2 Energía', 3, 3],
    ])
    expect(avance).toEqual([1, 2, 3])
  })

  it('un PDF casi sin texto se marca como escaneado y se divide en bloques', async () => {
    const r = await leerPdf(docFalso(Array.from({ length: 12 }, () => ({ items: [cuerpo('12')] }))))
    expect(r.sinTexto).toBe(true)
    expect(r.metodo).toBe('bloques')
    expect(r.partes).toHaveLength(2)
  })

  it('sin índice ni títulos, usa bloques de 10 páginas', async () => {
    const r = await leerPdf(docFalso(Array.from({ length: 15 }, () => ({ items: [cuerpo('Texto normal de una página cualquiera, sin títulos grandes ni índice.')] }))))
    expect(r.metodo).toBe('bloques')
    expect(r.partes.map((p) => p.titulo)).toEqual(['Páginas 1–10', 'Páginas 11–15'])
  })
})
