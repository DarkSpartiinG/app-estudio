import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { archivoDeFuente, asignarTemas, textoDePaginas } from '../datos/fuentes.ts'
import type { Fuente, Parte, Rango, Tema } from '../datos/tipos.ts'
import { imagenesDePaginas } from '../fuentes/navegador.ts'
import { paginasDeRangos, rangosATexto, rangosDePaginas, unirRangos } from '../ia/indice.ts'
import { textoDeError } from '../ia/tipos.ts'

// Las partes de un PDF como carpetas cerradas: cada tema del índice (o cada capítulo, en los libros
// grandes) es una carpeta con su nombre y cuántas páginas tiene. Al abrirla se ven sus diapositivas
// en miniatura; al tocar una, su texto. Las páginas sin contenido, omitidas o sin tema van en una
// carpeta aparte.

type Grupo = { clave: string; titulo: string; partes: Parte[]; secciones: Parte[]; rangos: Rango[]; paginas: number[] }

const MINIATURAS_POR_VEZ = 12
const LADO_MINIATURA = 360

export default function Carpetas({ fuente, partes, temas }: { fuente: Fuente; partes: Parte[]; temas: Tema[] }) {
  // Solo el número y cómo se leyó cada página (sin cargar su texto).
  const lecturas = useLiveQuery(
    async () => new Map((await db.paginas.where('fuenteId').equals(fuente.id).toArray()).map((p) => [p.numero, p.lectura])),
    [fuente.id],
  )

  const { grupos, apartadas } = useMemo(() => {
    const capitulos = partes.filter((p) => p.padreId === null)
    const fuera = new Map<number, string>()
    lecturas?.forEach((l, n) => {
      if (l === 'vacia') fuera.set(n, 'sin contenido')
      else if (l === 'omitida') fuera.set(n, 'omitida')
    })
    // En el índice por IA un tema puede tener varios rangos (varias partes con el mismo nombre): una sola carpeta.
    const porClave = new Map<string, Parte[]>()
    for (const c of capitulos) {
      const clave = fuente.metodo === 'ia' ? `t:${c.titulo}` : c.id
      porClave.set(clave, [...(porClave.get(clave) ?? []), c])
    }
    const grupos: Grupo[] = [...porClave.entries()].map(([clave, ps]) => {
      const rangos = unirRangos(ps.map((p) => ({ desde: p.desde, hasta: p.hasta })))
      return {
        clave,
        titulo: ps[0].titulo,
        partes: ps,
        secciones: fuente.metodo === 'ia' ? [] : partes.filter((s) => s.padreId === ps[0].id),
        rangos,
        paginas: paginasDeRangos(rangos).filter((n) => !fuera.has(n)),
      }
    })
    const cubiertas = new Set(grupos.flatMap((g) => paginasDeRangos(g.rangos)))
    for (let n = 1; n <= fuente.paginas; n++) if (!cubiertas.has(n) && !fuera.has(n)) fuera.set(n, 'sin tema')
    return { grupos, apartadas: fuera }
  }, [partes, lecturas, fuente.metodo, fuente.paginas])

  if (!lecturas) return null
  const numerosApartados = [...apartadas.keys()].sort((a, b) => a - b)
  return (
    <div className="pila">
      {grupos.map((g) => (
        <Carpeta key={g.clave} fuente={fuente} grupo={g} temas={temas} />
      ))}
      {numerosApartados.length > 0 && (
        <Carpeta
          fuente={fuente}
          temas={temas}
          apartada
          etiquetas={apartadas}
          grupo={{ clave: 'apartadas', titulo: 'Sin contenido u omitidas', partes: [], secciones: [], rangos: rangosDePaginas(numerosApartados), paginas: numerosApartados }}
        />
      )}
    </div>
  )
}

function Carpeta({ fuente, grupo: g, temas, apartada, etiquetas }: { fuente: Fuente; grupo: Grupo; temas: Tema[]; apartada?: boolean; etiquetas?: Map<number, string> }) {
  const [abierta, setAbierta] = useState(false)
  const temaId = g.partes[0]?.temaIds.find((t) => temas.some((x) => x.id === t))
  const tema = temas.find((t) => t.id === temaId)
  const n = g.paginas.length
  return (
    <details className={`tarjeta carpeta${apartada ? ' apartada' : ''}`} onToggle={(e) => setAbierta(e.currentTarget.open)}>
      <summary>
        <span className="carpeta-icono" aria-hidden="true">{abierta ? '📂' : '📁'}</span>
        <span className="carpeta-texto">
          <strong>{g.titulo}</strong>
          <span className="tenue">
            {n === 1 ? '1 página' : `${n} páginas`} · {rango(g.rangos)}
            {!apartada && (tema ? ` · Tema: ${tema.nombre}` : ' · Sin tema')}
          </span>
        </span>
      </summary>
      {abierta && (
        <div className="pila carpeta-contenido">
          {apartada && (
            <p className="tenue sin-margen">
              Estas páginas no se usan para crear preguntas (las omitidas aportan solo su título). Las sin contenido u omitidas se pueden volver a poner en la
              lista desde "Páginas con poco texto".
            </p>
          )}
          {!apartada && temas.length > 0 && <SelectorTema partes={g.partes} temas={temas} />}
          {g.secciones.length > 0 && (
            <div className="pila">
              <p className="tenue sin-margen">Si el capítulo tiene un tema, sus secciones van con él. Asigna una sección aparte solo si quieres separarla.</p>
              {g.secciones.map((s) => (
                <div key={s.id} className="seccion">
                  <div className="fila-parte">
                    <span>{s.titulo}</span>
                    <span className="tenue">{rango([s])}</span>
                  </div>
                  {temas.length > 0 && <SelectorTema partes={[s]} temas={temas} />}
                </div>
              ))}
            </div>
          )}
          {g.partes[0]?.resumen && <p className="tenue sin-margen">{g.partes[0].resumen}</p>}
          {n > 0 ? <Diapositivas fuenteId={fuente.id} numeros={g.paginas} etiquetas={etiquetas} /> : <p className="tenue sin-margen">No tiene páginas con contenido.</p>}
          {!apartada && <VistaTexto fuenteId={fuente.id} rangos={g.rangos} />}
        </div>
      )}
    </details>
  )
}

const rango = (rs: Rango[]) => {
  const total = paginasDeRangos(rs).length
  return `${total === 1 ? 'p.' : 'pp.'} ${rangosATexto(rs).replace(/-/g, '–')}`
}

export function SelectorTema({ partes, temas }: { partes: Parte[]; temas: Tema[] }) {
  const primera = partes[0]
  const actual = primera.temaIds.find((t) => temas.some((x) => x.id === t)) ?? ''
  const extra = primera.temaIds.length - (actual ? 1 : 0)
  return (
    <label className="selector-tema">
      <span className="tenue">Tema:</span>
      <select
        value={actual}
        onChange={(e) => {
          // Se cambia el tema principal y se conservan los demás (si una parte va en varios temas).
          for (const p of partes) {
            const otros = p.temaIds.filter((t) => t !== actual)
            void asignarTemas(p.id, e.target.value ? [e.target.value, ...otros] : otros)
          }
        }}
      >
        <option value="">Sin tema</option>
        {temas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
      </select>
      {extra > 0 && <span className="tenue">y {extra} más</span>}
    </label>
  )
}

// Miniaturas de las páginas, de a 12 (se dibujan en el celular al abrir la carpeta).
function Diapositivas({ fuenteId, numeros, etiquetas }: { fuenteId: string; numeros: number[]; etiquetas?: Map<number, string> }) {
  const [cuantas, setCuantas] = useState(MINIATURAS_POR_VEZ)
  const [urls, setUrls] = useState<Map<number, string>>(new Map())
  const [elegida, setElegida] = useState<number>()
  const [error, setError] = useState('')
  const creadas = useRef<string[]>([])
  useEffect(() => () => creadas.current.forEach((u) => URL.revokeObjectURL(u)), [])

  const visibles = numeros.slice(0, cuantas)
  const faltan = visibles.filter((n) => !urls.has(n))
  const claveFaltan = faltan.join(',')
  useEffect(() => {
    if (!claveFaltan) return
    let vigente = true
    ;(async () => {
      try {
        const archivo = await archivoDeFuente(fuenteId)
        if (!archivo) throw new Error('Falta el archivo de este PDF.')
        const imagenes = await imagenesDePaginas(archivo, claveFaltan.split(',').map(Number), LADO_MINIATURA)
        const nuevas = imagenes.map((i) => [i.numero, URL.createObjectURL(i.datos)] as const)
        creadas.current.push(...nuevas.map(([, u]) => u))
        if (vigente) setUrls((m) => new Map([...m, ...nuevas]))
      } catch (e) {
        if (vigente) setError(`No se pudieron mostrar las páginas: ${textoDeError(e)}`)
      }
    })()
    return () => {
      vigente = false
    }
  }, [fuenteId, claveFaltan])

  return (
    <div className="pila">
      <div className="rejilla-paginas">
        {visibles.map((n) => (
          <button key={n} type="button" className={`miniatura${elegida === n ? ' elegida' : ''}`} onClick={() => setElegida(elegida === n ? undefined : n)}>
            {urls.has(n) ? <img src={urls.get(n)} alt={`Página ${n}`} /> : <span className="miniatura-cargando">…</span>}
            <span>
              p. {n}
              {etiquetas?.get(n) && <span className="tenue"> · {etiquetas.get(n)}</span>}
            </span>
          </button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {numeros.length > cuantas && (
        <button type="button" className="boton-secundario" onClick={() => setCuantas((c) => c + MINIATURAS_POR_VEZ)}>
          Ver {Math.min(MINIATURAS_POR_VEZ, numeros.length - cuantas)} páginas más (quedan {numeros.length - cuantas})
        </button>
      )}
      {elegida !== undefined && <TextoDePagina fuenteId={fuenteId} numero={elegida} url={urls.get(elegida)} alCerrar={() => setElegida(undefined)} />}
    </div>
  )
}

function TextoDePagina({ fuenteId, numero, url, alCerrar }: { fuenteId: string; numero: number; url?: string; alCerrar: () => void }) {
  const texto = useLiveQuery(async () => (await textoDePaginas(fuenteId, numero, numero))[0], [fuenteId, numero])
  return (
    <div className="seccion">
      <div className="fila-parte">
        <strong>Página {numero}</strong>
        <button type="button" className="boton-enlace" onClick={alCerrar}>Cerrar</button>
      </div>
      {url && <img className="pagina-grande" src={url} alt={`Página ${numero}`} />}
      <div className="vista-texto">
        <pre>{texto?.lectura === 'vacia' ? '(sin contenido de estudio: no se usa)' : texto?.texto || 'Esta página no tiene texto.'}</pre>
      </div>
    </div>
  )
}

// Muestra el comienzo del texto sacado, para revisar que se leyó bien.
function VistaTexto({ fuenteId, rangos }: { fuenteId: string; rangos: Rango[] }) {
  const [texto, setTexto] = useState<string>()
  const clave = rangosATexto(rangos)
  useEffect(() => {
    let vigente = true
    Promise.all(rangos.map((r) => textoDePaginas(fuenteId, r.desde, r.hasta))).then((listas) => {
      if (!vigente) return
      const junto = listas
        .flat()
        .map((p) => (p.lectura === 'vacia' ? `— Página ${p.numero} — (sin contenido de estudio: no se usa)` : `— Página ${p.numero} —\n${p.texto}`))
        .join('\n\n')
      setTexto(junto.length > 2500 ? `${junto.slice(0, 2500)}…` : junto)
    })
    return () => {
      vigente = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- "clave" resume los rangos
  }, [fuenteId, clave])
  if (texto === undefined) return null
  return (
    <details className="vista-texto">
      <summary>Texto de esta carpeta (comienzo)</summary>
      <pre>{texto || 'No tiene texto.'}</pre>
    </details>
  )
}
