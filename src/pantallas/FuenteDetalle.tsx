import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { fechaLegible } from '../datos/fechas.ts'
import { archivoDeFuente, borrarFuente, partesDeFuente, releerPdf, renombrarFuente, seEstaLeyendo } from '../datos/fuentes.ts'
import { seUsaPorCapitulos } from '../datos/indice.ts'
import { temasDelCurso } from '../datos/temario.ts'
import { NOMBRES_ESTADO_FUENTE, type Fuente, type Parte, type Tema } from '../datos/tipos.ts'
import { leerPdfEnNavegador, tamanoLegible } from '../fuentes/navegador.ts'
import { Rectangulito, Rejilla } from '../piezas/Piezas.tsx'
import IndiceIA from './IndiceIA.tsx'
import LeerImagenes from './LeerImagenes.tsx'
import SelectorTema from './SelectorTema.tsx'

// Una fuente: primero su nombre y sus datos, después lo que se puede hacer con ella y, en un
// rectangulito aparte, sus páginas escaneadas. Los temas no van aquí: están en el curso.

export default function FuenteDetalle() {
  const { id, fuenteId } = useParams()
  const datos = useLiveQuery(async () => {
    const fuente = await db.fuentes.get(fuenteId ?? '')
    if (!fuente || fuente.cursoId !== id) return null
    const [partes, temas, curso, porCapitulos] = await Promise.all([partesDeFuente(fuente.id), temasDelCurso(fuente.cursoId), db.cursos.get(fuente.cursoId), seUsaPorCapitulos(fuente)])
    return { fuente, partes, temas, porCapitulos, cursoNombre: curso?.nombre ?? 'Curso' }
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

function Detalle({ fuente, partes, temas, porCapitulos, cursoNombre }: { fuente: Fuente; partes: Parte[]; temas: Tema[]; porCapitulos: boolean; cursoNombre: string }) {
  const capitulos = partes.filter((p) => p.padreId === null)
  const interrumpida = fuente.estado === 'procesando' && !seEstaLeyendo(fuente.id)

  return (
    <section className="pantalla">
      <Link to={`/cursos/${fuente.cursoId}`} className="enlace-volver">← {cursoNombre}</Link>
      <Renombrar fuente={fuente} />
      <p className="tenue sin-margen">
        {fuente.tipo === 'pdf' ? `PDF de ${fuente.paginas} páginas` : 'Foto'} · {tamanoLegible(fuente.bytes)} · Subida el {fechaLegible(fuente.creado)} ·{' '}
        {interrumpida ? 'La lectura se interrumpió' : NOMBRES_ESTADO_FUENTE[fuente.estado]}
      </p>
      {fuente.error && <p className="error">{fuente.error}</p>}
      {(fuente.estado === 'error' || interrumpida) && <Releer fuente={fuente} />}

      <AbrirArchivo fuente={fuente} />

      {fuente.tipo === 'pdf' && (fuente.estado === 'lista' || fuente.estado === 'sin-texto') && <LeerImagenes fuente={fuente} curso={cursoNombre} />}

      {fuente.tipo === 'pdf' && (fuente.estado === 'lista' || fuente.estado === 'sin-texto') && <IndiceIA fuente={fuente} />}

      {fuente.tipo === 'pdf' && fuente.paginas > 0 && (
        <Rejilla>
          <Rectangulito a={`/cursos/${fuente.cursoId}/fuentes/${fuente.id}/paginas`} icono="▦" titulo="Páginas escaneadas" detalle={fuente.paginas === 1 ? '1 página' : `${fuente.paginas} páginas`} />
          {porCapitulos && (
            <Rectangulito a={`/cursos/${fuente.cursoId}/fuentes/${fuente.id}/capitulos`} icono="☰" titulo="Capítulos" detalle={`${capitulos.length} · elige su tema`} />
          )}
        </Rejilla>
      )}

      {fuente.tipo === 'imagen' && (
        <>
          <h2>Tema de esta foto</h2>
          {capitulos.map((c) => (
            <div key={c.id} className="tarjeta pila">
              <strong>{c.titulo}</strong>
              {temas.length > 0 && <SelectorTema parte={c} temas={temas} />}
            </div>
          ))}
        </>
      )}
      {temas.length === 0 && (
        <p className="tenue sin-margen">Todavía no hay temas en este curso. {fuente.tipo === 'pdf' ? (porCapitulos ? 'Créalos desde “Capítulos” o' : 'Créalos con el índice por IA o') : 'Créalos'} en la pantalla del curso.</p>
      )}

      <h2>Borrar</h2>
      <Borrar fuente={fuente} />
    </section>
  )
}

// El nombre, con su botón para cambiarlo.
function Renombrar({ fuente }: { fuente: Fuente }) {
  const [editando, setEditando] = useState(false)
  const [nombre, setNombre] = useState(fuente.nombre)
  const [error, setError] = useState('')
  if (!editando) {
    return (
      <div className="titulo-con-accion">
        <h1 className="titulo-largo">{fuente.nombre}</h1>
        <button type="button" className="boton-icono" aria-label="Renombrar fuente" onClick={() => { setNombre(fuente.nombre); setEditando(true) }}>✎</button>
      </div>
    )
  }
  return (
    <form
      className="fila-agregar"
      onSubmit={async (ev) => {
        ev.preventDefault()
        try {
          await renombrarFuente(fuente.id, nombre)
          setError('')
          setEditando(false)
        } catch (e) {
          setError(e instanceof Error ? e.message : 'No se pudo renombrar.')
        }
      }}
    >
      <input aria-label="Nombre de la fuente" value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus />
      <button type="button" className="boton-secundario boton-corto" onClick={() => { setError(''); setEditando(false) }}>Cancelar</button>
      <button type="submit" className="boton-secundario boton-corto">Guardar</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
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
