import {
  partesDesdeIndice,
  partesDesdeTitulos,
  partesEnBloques,
  tamanoCuerpo,
  unirLigaduras,
  type BorradorParte,
  type EntradaIndice,
  type ItemTexto,
  type Metodo,
  type PaginaConTitulos,
} from './estructura.ts'

// Lee un PDF ya abierto con pdf.js: saca el texto de cada página y lo divide en partes.
// Recibe el documento de pdf.js para funcionar igual en el navegador y en las pruebas.

type ItemPdf = { str?: string; transform?: number[]; hasEOL?: boolean }
export type DocumentoPdf = {
  numPages: number
  getOutline(): Promise<OutlinePdf[] | null>
  getDestination(nombre: string): Promise<unknown[] | null>
  getPageIndex(ref: unknown): Promise<number>
  getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }>; cleanup?(): void }>
}
type OutlinePdf = { title: string; dest: string | unknown[] | null; items: OutlinePdf[] }

export type ResultadoPdf = {
  paginas: { numero: number; texto: string }[]
  partes: BorradorParte[]
  metodo: Metodo
  sinTexto: boolean // casi sin texto: probablemente escaneado (se tratará como fotos)
}

// Menos de esto por página, en promedio, y se considera un PDF sin texto (escaneado).
export const CARACTERES_MINIMOS_POR_PAGINA = 50

const tamanoDe = (t: number[] | undefined) => (t ? Math.round(Math.hypot(t[2], t[3]) * 10) / 10 : 0)

async function leerIndice(doc: DocumentoPdf): Promise<EntradaIndice[]> {
  const convertir = async (items: OutlinePdf[]): Promise<EntradaIndice[]> =>
    Promise.all(
      items.map(async (i) => {
        let pagina: number | null = null
        try {
          const dest = typeof i.dest === 'string' ? await doc.getDestination(i.dest) : i.dest
          if (dest?.[0] != null) pagina = typeof dest[0] === 'number' ? dest[0] + 1 : (await doc.getPageIndex(dest[0])) + 1
        } catch {
          pagina = null
        }
        return { titulo: i.title ?? '', pagina, hijos: await convertir(i.items ?? []) }
      }),
    )
  try {
    return await convertir((await doc.getOutline()) ?? [])
  } catch {
    return []
  }
}

export async function leerPdf(doc: DocumentoPdf, alAvanzar?: (hechas: number, total: number) => void): Promise<ResultadoPdf> {
  const total = doc.numPages
  const indice = await leerIndice(doc)
  const paginas: ResultadoPdf['paginas'] = []
  const conTitulos: PaginaConTitulos[] = []
  const conteo = new Map<number, number>() // tamaño de letra → caracteres
  let caracteres = 0

  for (let n = 1; n <= total; n++) {
    const pagina = await doc.getPage(n)
    const { items } = await pagina.getTextContent()
    let texto = ''
    const propios = new Map<number, number>()
    const conTam: ItemTexto[] = []
    for (const bruto of items as ItemPdf[]) {
      const str = bruto.str ?? ''
      texto += str + (bruto.hasEOL ? '\n' : '')
      const limpio = str.trim()
      if (!limpio) continue
      const tam = tamanoDe(bruto.transform)
      conTam.push({ str, tam })
      propios.set(tam, (propios.get(tam) ?? 0) + limpio.length)
      conteo.set(tam, (conteo.get(tam) ?? 0) + limpio.length)
    }
    // Solo se guardan los textos más grandes que la letra normal de la página (posibles títulos).
    const normal = tamanoCuerpo(propios)
    conTitulos.push({ numero: n, grandes: conTam.filter((i) => i.tam >= normal * 1.15) })
    texto = unirLigaduras(texto.replace(/[ \t]+\n/g, '\n')).trim()
    caracteres += texto.length
    paginas.push({ numero: n, texto })
    pagina.cleanup?.()
    alAvanzar?.(n, total)
  }

  const sinTexto = total > 0 && caracteres / total < CARACTERES_MINIMOS_POR_PAGINA
  if (sinTexto) return { paginas, partes: partesEnBloques(total), metodo: 'bloques', sinTexto }

  const porIndice = partesDesdeIndice(indice, total)
  if (porIndice.length) return { paginas, partes: porIndice, metodo: 'indice', sinTexto }
  const porTitulos = partesDesdeTitulos(conTitulos, tamanoCuerpo(conteo), total)
  if (porTitulos.length) return { paginas, partes: porTitulos, metodo: 'titulos', sinTexto }
  return { paginas, partes: partesEnBloques(total), metodo: 'bloques', sinTexto }
}
