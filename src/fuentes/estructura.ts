// Divide un PDF en partes (capítulos y sus secciones) sin IA. Tres métodos, en este orden:
//   1. "indice":  el índice (marcadores) que trae el PDF.
//   2. "titulos": títulos detectados por el tamaño de la letra (número de capítulo enorme,
//                 "Capítulo N", y secciones "N.M" en letra más grande que la normal).
//   3. "bloques": bloques de 10 páginas, si no se encontró nada mejor.
// Estas funciones no usan pdf.js: reciben datos ya leídos, para poder probarlas solas.

export type Metodo = 'indice' | 'titulos' | 'bloques'

export type ItemTexto = { str: string; tam: number }

export type EntradaIndice = { titulo: string; pagina: number | null; hijos: EntradaIndice[] }

export type BorradorParte = {
  titulo: string
  desde: number // primera página (empieza en 1)
  hasta: number // última página
  sugerirTema: boolean // parece un capítulo (y no portada, prefacio, apéndice...)
  secciones: BorradorParte[]
}

export const PAGINAS_POR_BLOQUE = 10

// Muchos PDF guardan "fi", "fl", "ff" como una sola letra y pdf.js las separa con un espacio:
// "clasifi cación" → "clasificación". Solo se une si sigue una letra minúscula.
export function unirLigaduras(texto: string): string {
  return texto.replace(/(?<=\p{L})(ffi|ffl|fi|fl|ff) (?=\p{Ll})/gu, '$1')
}

const limpiar = (s: string) => unirLigaduras(s.replace(/\s+/g, ' ').trim())

// "1 Fundamentos...", "Capítulo 3", "Unidad 2"... parecen capítulos; "Prefacio" o "Apéndice A", no.
export function pareceCapitulo(titulo: string): boolean {
  return /^\s*(\d{1,3}(\s|\.|$)|(cap[ií]tulo|chapter|unidad|tema|lecci[oó]n|m[oó]dulo)\s+\d+)/i.test(titulo)
}

// Da a cada entrada su rango de páginas: desde su página hasta la anterior a la siguiente.
function conRangos(entradas: { titulo: string; pagina: number; hijos: EntradaIndice[] }[], fin: number) {
  return entradas.map((e, i) => {
    const siguiente = entradas[i + 1]?.pagina
    return { ...e, hasta: Math.max(e.pagina, Math.min(fin, (siguiente ?? fin + 1) - 1)) }
  })
}

function validas(entradas: EntradaIndice[], desde: number, hasta: number) {
  return entradas
    .filter((e): e is EntradaIndice & { pagina: number } => e.pagina !== null && e.pagina >= desde && e.pagina <= hasta)
    .map((e, i) => ({ ...e, titulo: limpiar(e.titulo), i }))
    .filter((e) => e.titulo)
    .sort((a, b) => a.pagina - b.pagina || a.i - b.i)
}

export function partesDesdeIndice(indice: EntradaIndice[], totalPaginas: number): BorradorParte[] {
  const capitulos = conRangos(validas(indice, 1, totalPaginas), totalPaginas)
  if (capitulos.length < 2) return []
  const partes = capitulos.map((c) => ({
    titulo: c.titulo,
    desde: c.pagina,
    hasta: c.hasta,
    sugerirTema: pareceCapitulo(c.titulo),
    secciones: conRangos(validas(c.hijos, c.pagina, c.hasta), c.hasta).map((s) => ({
      titulo: s.titulo,
      desde: s.pagina,
      hasta: s.hasta,
      sugerirTema: false,
      secciones: [],
    })),
  }))
  return conInicio(partes)
}

// Si el primer capítulo no empieza en la página 1, agrega "Páginas iniciales" (portada, prefacio...).
function conInicio(partes: BorradorParte[]): BorradorParte[] {
  const primera = partes[0]?.desde ?? 1
  if (primera <= 1) return partes
  return [{ titulo: 'Páginas iniciales', desde: 1, hasta: primera - 1, sugerirTema: false, secciones: [] }, ...partes]
}

export type PaginaConTitulos = {
  numero: number
  grandes: ItemTexto[] // textos de letra más grande que la normal, en el orden de la página
}

// Tamaño de la letra normal del libro: el tamaño con más caracteres.
export function tamanoCuerpo(conteo: Map<number, number>): number {
  let mejor = 0
  let max = -1
  for (const [tam, n] of conteo) if (n > max) [mejor, max] = [tam, n]
  return mejor
}

export function partesDesdeTitulos(paginas: PaginaConTitulos[], cuerpo: number, totalPaginas: number): BorradorParte[] {
  if (cuerpo <= 0) return []
  type Cap = { numero: number; pagina: number; titulo: string; secciones: { titulo: string; pagina: number }[] }
  const capitulos: Cap[] = []

  // Dos formas de marcar el inicio de un capítulo. Se usa la primera que dé al menos
  // dos capítulos seguidos (1, 2, 3...): el número enorme es la más confiable.
  //   a) Número de capítulo enorme (5 veces la letra normal o más).
  //   b) "Capítulo N" en letra grande, una sola vez en la página y entre lo más grande de ella
  //      (en el índice impreso aparece muchas veces, o al lado de un título más grande).
  const PALABRA = /^(cap[ií]tulo|chapter|unidad)\s+(\d+)/i
  const candidatos = paginas.map((p) => {
    const items = p.grandes.filter((i) => limpiar(i.str))
    const maximo = Math.max(0, ...items.map((i) => i.tam))
    const enorme = items.find((i) => /^\d{1,3}$/.test(limpiar(i.str)) && i.tam >= 5 * cuerpo)
    const conPalabra = items.filter((i) => i.tam >= 1.5 * cuerpo && PALABRA.test(limpiar(i.str)))
    const palabra = conPalabra.length === 1 && conPalabra[0].tam >= 0.8 * maximo ? conPalabra[0] : undefined
    return {
      enorme: enorme ? { item: enorme, numero: Number(limpiar(enorme.str)) } : undefined,
      palabra: palabra ? { item: palabra, numero: Number(limpiar(palabra.str).match(PALABRA)![2]) } : undefined,
    }
  })
  const cadena = (clave: 'enorme' | 'palabra') => {
    const paginasCap = new Map<number, { item: ItemTexto; numero: number }>()
    let ultimo = 0
    paginas.forEach((p, i) => {
      const c = candidatos[i][clave]
      if (c && (ultimo === 0 ? c.numero <= 2 : c.numero === ultimo + 1)) {
        paginasCap.set(p.numero, c)
        ultimo = c.numero
      }
    })
    return paginasCap
  }
  const porNumero = cadena('enorme')
  const inicios = porNumero.size >= 2 ? porNumero : cadena('palabra')

  for (const p of paginas) {
    const items = p.grandes.filter((i) => limpiar(i.str))
    const inicio = inicios.get(p.numero)
    if (inicio) {
      const { item: enorme, numero } = inicio
      const titulo = limpiar(
        items
          .filter((i) => i !== enorme && i.tam >= 1.8 * cuerpo && limpiar(i.str).length >= 2 && !/^(cap[ií]tulo|chapter|unidad)\s+\d+$/i.test(limpiar(i.str)) && !/^www\.|\.(com|org|net)\b/i.test(i.str))
          .map((i) => i.str)
          .join(' '),
      ).slice(0, 120)
      capitulos.push({ numero, pagina: p.numero, titulo: `${numero} ${titulo || `Capítulo ${numero}`}`, secciones: [] })
      continue
    }

    // Secciones "N.M Título" del capítulo actual, en letra al menos 1,25 veces la normal.
    const cap = capitulos.at(-1)
    if (!cap) continue
    for (let k = 0; k < items.length; k++) {
      const it = items[k]
      const s = limpiar(it.str)
      const m = s.match(/^(\d{1,3})\.(\d{1,2})(?:\s+(.*))?$/)
      if (!m || it.tam < 1.25 * cuerpo || Number(m[1]) !== cap.numero) continue
      const menor = Number(m[2])
      const ultima = cap.secciones.at(-1)
      const ultimoMenor = ultima ? Number(ultima.titulo.match(/^\d+\.(\d+)/)![1]) : 0
      if (menor !== ultimoMenor + 1) continue
      // Si el número viene solo ("1.1"), el título son los textos siguientes del mismo tamaño.
      let titulo = m[3] ?? ''
      for (let j = k + 1; !m[3] && j < items.length && j <= k + 6 && titulo.length < 100; j++) {
        const sig = items[j]
        if (Math.abs(sig.tam - it.tam) > 0.6 || /^\d{1,3}\.\d{1,2}\b/.test(limpiar(sig.str))) break
        titulo += ' ' + sig.str
      }
      cap.secciones.push({ titulo: limpiar(`${m[1]}.${m[2]} ${titulo}`).slice(0, 110), pagina: p.numero })
    }
  }

  if (capitulos.length < 2) return []
  const conHasta = conRangos(capitulos.map((c) => ({ titulo: c.titulo, pagina: c.pagina, hijos: [] })), totalPaginas)
  const partes = capitulos.map((c, i) => ({
    titulo: c.titulo,
    desde: c.pagina,
    hasta: conHasta[i].hasta,
    sugerirTema: true,
    secciones: conRangos(
      c.secciones.map((s) => ({ titulo: s.titulo, pagina: s.pagina, hijos: [] })),
      conHasta[i].hasta,
    ).map((s) => ({ titulo: s.titulo, desde: s.pagina, hasta: s.hasta, sugerirTema: false, secciones: [] })),
  }))
  return conInicio(partes)
}

export function partesEnBloques(totalPaginas: number, porBloque = PAGINAS_POR_BLOQUE): BorradorParte[] {
  const partes: BorradorParte[] = []
  for (let desde = 1; desde <= totalPaginas; desde += porBloque) {
    const hasta = Math.min(totalPaginas, desde + porBloque - 1)
    partes.push({ titulo: desde === hasta ? `Página ${desde}` : `Páginas ${desde}–${hasta}`, desde, hasta, sugerirTema: false, secciones: [] })
  }
  return partes
}
