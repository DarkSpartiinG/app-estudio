import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { archivoDeFuente, asignarTemas, borrarFuente, crearTemasDesdePartes, partesDeFuente, releerPdf, seEstaLeyendo, textoDeParte } from '../datos/fuentes.ts'
import { temasDelCurso } from '../datos/temario.ts'
import { NOMBRES_ESTADO_FUENTE, type Fuente, type Parte, type Tema } from '../datos/tipos.ts'
import { leerPdfEnNavegador, tamanoLegible } from '../fuentes/navegador.ts'
import LeerImagenes from './LeerImagenes.tsx'

const METODOS = {
  indice: 'según el índice del PDF',
  titulos: 'según los títulos detectados (el PDF no trae índice)',
  bloques: 'en bloques de 10 páginas (no se encontraron capítulos)',
}

export default function FuenteDetalle() {
  const { id, fuenteId } = useParams()
  const datos = useLiveQuery(async () => {
    const fuente = await db.fuentes.get(fuenteId ?? '')
    if (!fuente || fuente.cursoId !== id) return null
    const [partes, temas, curso] = await Promise.all([partesDeFuente(fuente.id), temasDelCurso(fuente.cursoId), db.cursos.get(fuente.cursoId)])
    return { fuente, partes, temas, cursoNombre: curso?.nombre ?? 'Curso' }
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
  return <Detalle key={datos.fuente.id} {...datos} />
}

function Detalle({ fuente, partes, temas, cursoNombre }: { fuente: Fuente; partes: Parte[]; temas: Tema[]; cursoNombre: string }) {
  const capitulos = partes.filter((p) => p.padreId === null)
  const interrumpida = fuente.estado === 'procesando' && !seEstaLeyendo(fuente.id)

  return (
    <section className="pantalla">
      <Link to={`/cursos/${fuente.cursoId}`} className="enlace-volver">← {cursoNombre}</Link>
      <h1 className="titulo-largo">{fuente.nombre}</h1>
      <p className="tenue sin-margen">
        {fuente.tipo === 'pdf' ? `PDF de ${fuente.paginas} páginas` : 'Foto'} · {tamanoLegible(fuente.bytes)} ·{' '}
        {interrumpida ? 'La lectura se interrumpió' : NOMBRES_ESTADO_FUENTE[fuente.estado]}
      </p>
      {fuente.error && <p className="error">{fuente.error}</p>}
      {(fuente.estado === 'error' || interrumpida) && <Releer fuente={fuente} />}

      <AbrirArchivo fuente={fuente} />

      {fuente.tipo === 'pdf' && (fuente.estado === 'lista' || fuente.estado === 'sin-texto') && <LeerImagenes fuente={fuente} curso={cursoNombre} />}

      {fuente.tipo === 'pdf' && fuente.metodo && partes.length > 0 && (
        <>
          <p className="tenue sin-margen">
            Dividido en {capitulos.length} partes {METODOS[fuente.metodo]}. Asigna cada parte a un tema: la IA usará solo las partes
            del tema que le pidas.
          </p>
          <CrearTemas partes={capitulos} />
        </>
      )}

      <h2>{fuente.tipo === 'pdf' ? 'Partes' : 'Tema de esta foto'}</h2>
      {capitulos.map((c) => (
        <FilaParte key={c.id} parte={c} secciones={partes.filter((p) => p.padreId === c.id)} temas={temas} fuente={fuente} />
      ))}
      {temas.length === 0 && (
        <p className="tenue">Todavía no hay temas en este curso. {fuente.tipo === 'pdf' ? 'Créalos desde los capítulos (arriba) o' : 'Créalos'} en la pantalla del curso.</p>
      )}

      <h2>Borrar</h2>
      <Borrar fuente={fuente} />
    </section>
  )
}

function SelectorTema({ parte, temas }: { parte: Parte; temas: Tema[] }) {
  const actual = parte.temaIds.find((t) => temas.some((x) => x.id === t)) ?? ''
  const extra = parte.temaIds.length - (actual ? 1 : 0)
  return (
    <label className="selector-tema">
      <span className="tenue">Tema:</span>
      <select
        value={actual}
        onChange={(e) => {
          // Se cambia el tema principal y se conservan los demás (si una parte va en varios temas).
          const otros = parte.temaIds.filter((t) => t !== actual)
          void asignarTemas(parte.id, e.target.value ? [e.target.value, ...otros] : otros)
        }}
      >
        <option value="">Sin tema</option>
        {temas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
      </select>
      {extra > 0 && <span className="tenue">y {extra} más</span>}
    </label>
  )
}

function FilaParte({ parte, secciones, temas, fuente }: { parte: Parte; secciones: Parte[]; temas: Tema[]; fuente: Fuente }) {
  const [abierta, setAbierta] = useState(false)
  return (
    <div className="tarjeta pila">
      <div className="fila-parte">
        <strong>{parte.titulo}</strong>
        {fuente.tipo === 'pdf' && <span className="tenue">{rango(parte)}</span>}
      </div>
      {temas.length > 0 && <SelectorTema parte={parte} temas={temas} />}
      {fuente.tipo === 'pdf' && (
        <button type="button" className="boton-enlace" onClick={() => setAbierta(!abierta)}>
          {abierta ? 'Ocultar' : secciones.length ? `Ver ${secciones.length} secciones y el texto` : 'Ver el texto'}
        </button>
      )}
      {abierta && (
        <div className="pila">
          {secciones.length > 0 && (
            <p className="tenue sin-margen">Si el capítulo tiene un tema, sus secciones van con él. Asigna una sección aparte solo si quieres separarla.</p>
          )}
          {secciones.map((s) => (
            <div key={s.id} className="seccion">
              <div className="fila-parte">
                <span>{s.titulo}</span>
                <span className="tenue">{rango(s)}</span>
              </div>
              {temas.length > 0 && <SelectorTema parte={s} temas={temas} />}
            </div>
          ))}
          <VistaTexto parte={parte} />
        </div>
      )}
    </div>
  )
}

const rango = (p: Parte) => (p.desde === p.hasta ? `p. ${p.desde}` : `pp. ${p.desde}–${p.hasta}`)

// Muestra el comienzo del texto sacado, para revisar que se leyó bien.
function VistaTexto({ parte }: { parte: Parte }) {
  const [texto, setTexto] = useState<string>()
  useEffect(() => {
    let vigente = true
    textoDeParte(parte.id).then((paginas) => {
      if (!vigente) return
      const junto = paginas
        .map((p) => (p.lectura === 'vacia' ? `— Página ${p.numero} — (sin contenido de estudio: no se usa)` : `— Página ${p.numero} —\n${p.texto}`))
        .join('\n\n')
      setTexto(junto.length > 2500 ? `${junto.slice(0, 2500)}…` : junto)
    })
    return () => {
      vigente = false
    }
  }, [parte.id])
  if (texto === undefined) return null
  return (
    <details className="vista-texto">
      <summary>Texto que se sacó de esta parte (comienzo)</summary>
      <pre>{texto || 'Esta parte no tiene texto.'}</pre>
    </details>
  )
}

function CrearTemas({ partes }: { partes: Parte[] }) {
  const navigate = useNavigate()
  const [abierto, setAbierto] = useState(false)
  const [elegidas, setElegidas] = useState<string[]>(() => partes.filter((p) => p.sugerirTema && p.temaIds.length === 0).map((p) => p.id))
  const [error, setError] = useState('')
  if (!abierto) return <button type="button" className="boton-secundario" onClick={() => setAbierto(true)}>Crear temas desde los capítulos…</button>
  const alternar = (id: string) => setElegidas((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))
  return (
    <div className="tarjeta pila">
      <p className="sin-margen">Se crea un tema por cada parte marcada, con su mismo nombre. Ya vienen marcados los que parecen capítulos.</p>
      <div className="fila-botones">
        <button type="button" className="boton-secundario" onClick={() => setElegidas(partes.map((p) => p.id))}>Marcar todo</button>
        <button type="button" className="boton-secundario" onClick={() => setElegidas([])}>Desmarcar todo</button>
      </div>
      {partes.map((p) => (
        <label key={p.id} className="fila-check">
          <input type="checkbox" checked={elegidas.includes(p.id)} onChange={() => alternar(p.id)} />
          <span>
            {p.titulo} <span className="tenue">{p.temaIds.length > 0 ? '(ya tiene tema)' : ''}</span>
          </span>
        </label>
      ))}
      {error && <p className="error">{error}</p>}
      <div className="fila-botones">
        <button type="button" className="boton-secundario" onClick={() => setAbierto(false)}>Cancelar</button>
        <button
          type="button"
          className="boton-secundario"
          disabled={elegidas.length === 0}
          onClick={async () => {
            try {
              await crearTemasDesdePartes(elegidas)
              setAbierto(false)
              navigate(`/cursos/${partes[0].cursoId}`)
            } catch (e) {
              setError(e instanceof Error ? e.message : 'No se pudieron crear los temas.')
            }
          }}
        >
          Crear {elegidas.length} {elegidas.length === 1 ? 'tema' : 'temas'}
        </button>
      </div>
    </div>
  )
}

function AbrirArchivo({ fuente }: { fuente: Fuente }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    let creada: string | undefined
    archivoDeFuente(fuente.id).then((datos) => {
      if (!datos) return
      creada = URL.createObjectURL(datos)
      setUrl(creada)
    })
    return () => {
      if (creada) URL.revokeObjectURL(creada)
    }
  }, [fuente.id])
  if (!url) return null
  if (fuente.tipo === 'imagen') return <img className="vista-foto" src={url} alt={fuente.nombre} />
  return <a className="boton-secundario centrado" href={url} target="_blank" rel="noreferrer">Abrir el PDF</a>
}

function Releer({ fuente }: { fuente: Fuente }) {
  const [progreso, setProgreso] = useState<string>()
  const [error, setError] = useState('')
  return (
    <div className="pila">
      <button
        type="button"
        className="boton-secundario"
        disabled={progreso !== undefined}
        onClick={async () => {
          setError('')
          setProgreso('Empezando…')
          try {
            await releerPdf(fuente.id, leerPdfEnNavegador, (h, t) => h % 10 === 0 && setProgreso(`Leyendo página ${h} de ${t}`))
          } catch (e) {
            setError(e instanceof Error ? e.message : 'No se pudo volver a leer.')
          }
          setProgreso(undefined)
        }}
      >
        {progreso ?? 'Volver a leer el PDF'}
      </button>
      {error && <p className="error">{error}</p>}
    </div>
  )
}

function Borrar({ fuente }: { fuente: Fuente }) {
  const navigate = useNavigate()
  const [abierto, setAbierto] = useState(false)
  if (!abierto) return <button type="button" className="boton-peligro-suave" onClick={() => setAbierto(true)}>Borrar esta fuente…</button>
  return (
    <div className="tarjeta peligro">
      <p className="sin-margen">
        Se borra “{fuente.nombre}” de este dispositivo, con su texto y sus partes. Tus temas y preguntas no se borran.
      </p>
      <div className="fila-botones">
        <button type="button" className="boton-secundario" onClick={() => setAbierto(false)}>Cancelar</button>
        <button
          type="button"
          className="boton-peligro"
          onClick={async () => {
            await borrarFuente(fuente.id)
            navigate(`/cursos/${fuente.cursoId}`, { replace: true })
          }}
        >
          Borrar para siempre
        </button>
      </div>
    </div>
  )
}
