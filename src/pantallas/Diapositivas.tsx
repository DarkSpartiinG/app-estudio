import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { archivoDeFuente, textoDePaginas } from '../datos/fuentes.ts'
import type { Fuente, PaginaFuente } from '../datos/tipos.ts'
import { abrirDibujante, type Dibujante } from '../fuentes/navegador.ts'
import { useRecordado } from '../piezas/useRecordado.ts'
import { Icono } from '../piezas/Icono.tsx'
import { paginasDeRangos, rangosATexto, textoARangos } from '../ia/indice.ts'
import { textoDeError } from '../ia/tipos.ts'

// Páginas escaneadas de un PDF: una sola cuadrícula, como en un administrador de archivos. Es solo el
// documento; los temas van aparte, en el curso.
//   ?ver=3-10,15  muestra solo esas páginas (se llega así desde un tema o un capítulo)
//   ?pagina=7     abre esa página en grande (el botón "atrás" del celular la cierra)

const LADO_MINIATURA = 360
const LADO_PAGINA = 1600

type Lecturas = Map<number, PaginaFuente['lectura']>

export default function Diapositivas() {
  const { id, fuenteId } = useParams()
  const datos = useLiveQuery(async () => {
    const fuente = await db.fuentes.get(fuenteId ?? '')
    if (!fuente || fuente.cursoId !== id || fuente.tipo !== 'pdf') return null
    const lecturas: Lecturas = new Map((await db.paginas.where('fuenteId').equals(fuente.id).toArray()).map((p) => [p.numero, p.lectura]))
    return { fuente, lecturas }
  }, [id, fuenteId])

  if (datos === undefined) return null
  if (datos === null) {
    return (
      <section className="pantalla">
        <Link to={`/cursos/${id}`} className="enlace-volver">← Volver al curso</Link>
        <div className="tarjeta vacia">Esta fuente no existe o fue borrada.</div>
      </section>
    )
  }
  return <Cuadricula key={datos.fuente.id} {...datos} />
}

const etiquetaDe = (lectura: PaginaFuente['lectura']) => (lectura === 'vacia' ? 'sin contenido' : lectura === 'omitida' ? 'omitida' : undefined)

function Cuadricula({ fuente, lecturas }: { fuente: Fuente; lecturas: Lecturas }) {
  const navigate = useNavigate()
  const { state } = useLocation()
  const [params, setParams] = useSearchParams()
  const { dibujante, error } = useDibujante(fuente.id)
  const [proporcion, setProporcion] = useState<string>()

  const ver = params.get('ver')
  const numeros = useMemo(() => {
    const todas = Array.from({ length: fuente.paginas }, (_, i) => i + 1)
    if (!ver) return todas
    try {
      return paginasDeRangos(textoARangos(ver, fuente.paginas))
    } catch {
      return todas
    }
  }, [ver, fuente.paginas])
  const filtrada = numeros.length < fuente.paginas

  const elegida = Number(params.get('pagina'))
  const abierta = numeros.includes(elegida) ? elegida : undefined

  function irA(n: number) {
    const p = new URLSearchParams(params)
    p.set('pagina', String(n))
    // Al pasar de una página a otra no se agregan pasos al botón "atrás": uno solo vuelve a la cuadrícula.
    setParams(p, abierta === undefined ? { state: { desdeCuadricula: true } } : { replace: true, state })
  }
  function cerrar() {
    if (state?.desdeCuadricula) return navigate(-1)
    const p = new URLSearchParams(params)
    p.delete('pagina')
    setParams(p, { replace: true })
  }

  const apartadas = numeros.filter((n) => etiquetaDe(lecturas.get(n))).length
  return (
    <>
      <section className="pantalla" inert={abierta !== undefined}>
        <Link to={`/cursos/${fuente.cursoId}/fuentes/${fuente.id}`} className="enlace-volver">← {fuente.nombre}</Link>
        <h1>Diapositivas</h1>
        <p className="tenue sin-margen">
          {filtrada ? `Páginas ${rangosATexto(textoARangos(ver ?? '', fuente.paginas)).replace(/-/g, '–')} de ${fuente.paginas}` : `${fuente.paginas} páginas`}
          {apartadas > 0 && ` · ${apartadas} con borde punteado: sin contenido u omitidas`}
        </p>
        {filtrada && <Link to="?" replace className="enlace-volver">Ver todas las páginas</Link>}
        {error && <p className="error">No se pueden mostrar las imágenes: {error}</p>}
        <div className="rejilla-diapositivas" style={proporcion ? ({ '--proporcion': proporcion } as React.CSSProperties) : undefined}>
          {numeros.map((n) => (
            <Miniatura key={n} numero={n} etiqueta={etiquetaDe(lecturas.get(n))} dibujante={dibujante} alAbrir={() => irA(n)} alMedir={proporcion ? undefined : setProporcion} />
          ))}
        </div>
      </section>
      {abierta !== undefined && <Visor fuente={fuente} numeros={numeros} numero={abierta} dibujante={dibujante} irA={irA} alCerrar={cerrar} />}
    </>
  )
}

// Mantiene el PDF abierto mientras se está en esta pantalla.
function useDibujante(fuenteId: string) {
  const [dibujante, setDibujante] = useState<Dibujante>()
  const [error, setError] = useState('')
  useEffect(() => {
    let vigente = true
    let abierto: Dibujante | undefined
    archivoDeFuente(fuenteId)
      .then((archivo) => {
        if (!vigente) return
        if (!archivo) throw new Error('falta el archivo de este PDF en el dispositivo.')
        abierto = abrirDibujante(archivo)
        setDibujante(abierto)
      })
      .catch((e) => vigente && setError(textoDeError(e)))
    return () => {
      vigente = false
      abierto?.cerrar()
    }
  }, [fuenteId])
  return { dibujante, error }
}

// Dibuja una página cuando "pedir" es verdadero y guarda su imagen hasta salir de la pantalla.
function useImagen(dibujante: Dibujante | undefined, numero: number, lado: number, pedir: boolean) {
  const [url, setUrl] = useState<string>()
  const [fallo, setFallo] = useState('')
  const creada = useRef<string>(undefined)
  useEffect(() => {
    if (!dibujante || !pedir || creada.current) return
    let vigente = true
    dibujante
      .dibujar(numero, lado, () => vigente)
      .then((datos) => {
        if (!vigente || !datos) return
        creada.current = URL.createObjectURL(datos)
        setUrl(creada.current)
      })
      .catch((e) => vigente && setFallo(textoDeError(e)))
    return () => {
      vigente = false
    }
  }, [dibujante, numero, lado, pedir])
  useEffect(
    () => () => {
      if (creada.current) URL.revokeObjectURL(creada.current)
      creada.current = undefined
    },
    [],
  )
  return { url, fallo }
}

// Cada miniatura se dibuja recién cuando está por verse: así un libro de 1200 páginas no traba el celular.
function Miniatura(props: { numero: number; etiqueta?: string; dibujante?: Dibujante; alAbrir: () => void; alMedir?: (proporcion: string) => void }) {
  const boton = useRef<HTMLButtonElement>(null)
  const [cerca, setCerca] = useState(false)
  const { url, fallo } = useImagen(props.dibujante, props.numero, LADO_MINIATURA, cerca)
  useEffect(() => {
    if (!boton.current || url) return
    const observador = new IntersectionObserver((entradas) => setCerca(entradas.at(-1)!.isIntersecting), { rootMargin: '400px' })
    observador.observe(boton.current)
    return () => observador.disconnect()
  }, [url])
  return (
    <button ref={boton} type="button" className={`diapositiva${props.etiqueta ? ' apartada' : ''}`} onClick={props.alAbrir}>
      <span className="diapositiva-imagen">
        {url ? (
          <img src={url} alt="" onLoad={(e) => props.alMedir?.(`${e.currentTarget.naturalWidth} / ${e.currentTarget.naturalHeight}`)} />
        ) : (
          fallo ? <Icono nombre="alerta" /> : <span aria-hidden="true">…</span>
        )}
      </span>
      <span className="diapositiva-pie">
        <span className="solo-lector">Página </span>
        {props.numero}
        {props.etiqueta && <span className="tenue"> · {props.etiqueta}</span>}
      </span>
    </button>
  )
}

function Visor(props: { fuente: Fuente; numeros: number[]; numero: number; dibujante?: Dibujante; irA: (n: number) => void; alCerrar: () => void }) {
  const { fuente, numeros, numero } = props
  const marco = useRef<HTMLDivElement>(null)
  const i = numeros.indexOf(numero)
  // La página se ve con un poco menos de brillo, para que el blanco no deslumbre. Se recuerda la elección.
  const [originales, setOriginales] = useRecordado('paginas-colores-originales', false)
  const texto = useLiveQuery(async () => ({ numero, pagina: (await textoDePaginas(fuente.id, numero, numero))[0] }), [fuente.id, numero])
  useEffect(() => marco.current?.focus(), [])
  useEffect(() => marco.current?.scrollTo(0, 0), [numero])
  return (
    <div ref={marco} className="visor" role="dialog" aria-modal="true" aria-label={`Página ${numero}`} tabIndex={-1} onKeyDown={(e) => e.key === 'Escape' && props.alCerrar()}>
      <div className="visor-contenido">
        <div className="titulo-seccion">
          <strong>Página {numero} de {fuente.paginas}</strong>
          <button type="button" className="boton-secundario boton-corto" onClick={props.alCerrar}>Cerrar</button>
        </div>
        <PaginaGrande key={numero} numero={numero} dibujante={props.dibujante} suavizada={!originales} />
        <button type="button" className="boton-enlace" aria-pressed={originales} onClick={() => setOriginales(!originales)}>{originales ? 'Suavizar el brillo' : 'Ver colores originales'}</button>
        <div className="fila-botones">
          <button type="button" className="boton-secundario" disabled={i <= 0} onClick={() => props.irA(numeros[i - 1])}>← Anterior</button>
          <button type="button" className="boton-secundario" disabled={i >= numeros.length - 1} onClick={() => props.irA(numeros[i + 1])}>Siguiente →</button>
        </div>
        {texto?.numero === numero && (
          <div className="vista-texto">
            <strong>Texto de esta página</strong>
            <pre>{texto.pagina?.lectura === 'vacia' ? '(sin contenido de estudio: no se usa)' : texto.pagina?.texto || 'Esta página no tiene texto.'}</pre>
          </div>
        )}
      </div>
    </div>
  )
}

function PaginaGrande({ numero, dibujante, suavizada }: { numero: number; dibujante?: Dibujante; suavizada: boolean }) {
  const { url, fallo } = useImagen(dibujante, numero, LADO_PAGINA, true)
  if (fallo) return <p className="error">No se pudo mostrar la página: {fallo}</p>
  if (!url) return <div className="pagina-cargando" role="status">{dibujante ? 'Dibujando la página…' : 'Sin imagen'}</div>
  return <img className={`pagina-grande${suavizada ? ' suavizada' : ''}`} src={url} alt={`Página ${numero}`} />
}
