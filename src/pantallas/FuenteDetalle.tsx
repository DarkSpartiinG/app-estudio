import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { carpetasDelCurso, moverFuentes } from '../datos/carpetas.ts'
import { fechaLegible } from '../datos/fechas.ts'
import { archivoDeFuente, borrarFuente, partesDeFuente, releerPdf, renombrarFuente, seEstaLeyendo } from '../datos/fuentes.ts'
import { seUsaPorCapitulos } from '../datos/indice.ts'
import { temasDelCurso } from '../datos/temario.ts'
import { NOMBRES_ESTADO_FUENTE, type Carpeta, type Fuente, type Parte, type Tema } from '../datos/tipos.ts'
import { leerPdfEnNavegador, tamanoLegible } from '../fuentes/navegador.ts'
import { Icono } from '../piezas/Icono.tsx'
import { Rectangulito, Rejilla, TituloEditable } from '../piezas/Piezas.tsx'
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
    const [partes, temas, curso, porCapitulos, carpetas] = await Promise.all([partesDeFuente(fuente.id), temasDelCurso(fuente.cursoId), db.cursos.get(fuente.cursoId), seUsaPorCapitulos(fuente), carpetasDelCurso(fuente.cursoId)])
    return { fuente, partes, temas, porCapitulos, carpetas, cursoNombre: curso?.nombre ?? 'Curso' }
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

function Detalle({ fuente, partes, temas, porCapitulos, carpetas, cursoNombre }: { fuente: Fuente; partes: Parte[]; temas: Tema[]; porCapitulos: boolean; carpetas: Carpeta[]; cursoNombre: string }) {
  const capitulos = partes.filter((p) => p.padreId === null)
  const carpeta = carpetas.find((c) => c.id === fuente.carpetaId)
  // De dónde se vino: su carpeta o el curso.
  const lugar = carpeta ? `/cursos/${fuente.cursoId}/carpetas/${carpeta.id}` : `/cursos/${fuente.cursoId}`
  const interrumpida = fuente.estado === 'procesando' && !seEstaLeyendo(fuente.id)

  return (
    <section className="pantalla">
      <Link to={lugar} className="enlace-volver">← {carpeta?.nombre ?? cursoNombre}</Link>
      <TituloEditable nombre={fuente.nombre} de="fuente" alGuardar={(nombre) => renombrarFuente(fuente.id, nombre)} />
      <p className="tenue sin-margen">
        {fuente.tipo === 'pdf' ? `PDF de ${fuente.paginas} páginas` : 'Foto'} · {tamanoLegible(fuente.bytes)} · Subida el {fechaLegible(fuente.creado)} ·{' '}
        {interrumpida ? 'La lectura se interrumpió' : NOMBRES_ESTADO_FUENTE[fuente.estado]}
      </p>
      <ElegirCarpeta fuente={fuente} carpetas={carpetas} />
      {fuente.error && <p className="error">{fuente.error}</p>}
      {(fuente.estado === 'error' || interrumpida) && <Releer fuente={fuente} />}

      <AbrirArchivo fuente={fuente} />

      {fuente.tipo === 'pdf' && (fuente.estado === 'lista' || fuente.estado === 'sin-texto') && <LeerImagenes fuente={fuente} curso={cursoNombre} />}

      {fuente.tipo === 'pdf' && (fuente.estado === 'lista' || fuente.estado === 'sin-texto') && <IndiceIA fuente={fuente} />}

      {fuente.tipo === 'pdf' && fuente.paginas > 0 && (
        <Rejilla>
          <Rectangulito a={`/cursos/${fuente.cursoId}/fuentes/${fuente.id}/paginas`} icono="cuadricula" titulo="Páginas escaneadas" detalle={fuente.paginas === 1 ? '1 página' : `${fuente.paginas} páginas`} />
          {porCapitulos && (
            <Rectangulito a={`/cursos/${fuente.cursoId}/fuentes/${fuente.id}/capitulos`} icono="lista" titulo="Capítulos" detalle={`${capitulos.length} · elige su tema`} />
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
      <Borrar fuente={fuente} volverA={lugar} />
    </section>
  )
}

// En qué carpeta está. Solo aparece si el curso tiene carpetas.
function ElegirCarpeta({ fuente, carpetas }: { fuente: Fuente; carpetas: Carpeta[] }) {
  const [error, setError] = useState('')
  if (carpetas.length === 0) return null
  return (
    <>
      <label className="ordenar">
        <span className="tenue">Carpeta:</span>
        <select
          value={carpetas.some((c) => c.id === fuente.carpetaId) ? fuente.carpetaId : ''}
          onChange={(e) => moverFuentes([fuente.id], e.target.value || null).then(() => setError(''), (x: Error) => setError(x.message))}
        >
          <option value="">Sin carpeta</option>
          {carpetas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
      </label>
      {error && <p className="error" role="alert">{error}</p>}
    </>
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

function Borrar({ fuente, volverA }: { fuente: Fuente; volverA: string }) {
  const navigate = useNavigate()
  const [abierto, setAbierto] = useState(false)
  if (!abierto) return <button type="button" className="boton-peligro-suave" onClick={() => setAbierto(true)}><Icono nombre="papelera" />Borrar esta fuente…</button>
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
            navigate(volverA, { replace: true })
          }}
        >
          <Icono nombre="papelera" />
          Borrar para siempre
        </button>
      </div>
    </div>
  )
}
