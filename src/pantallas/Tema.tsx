import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { fechaLegible } from '../datos/fechas.ts'
import {
  borrarPregunta,
  borrarTema,
  cambiarEnfoque,
  crearPregunta,
  dividirTema,
  editarPregunta,
  renombrarTema,
  temasDelCurso,
  unirTemas,
  type DatosPregunta,
} from '../datos/temario.ts'
import { ENFOQUES, NOMBRES_TIPO_ACTIVIDAD, type Curso, type Tarjeta, type Tema as TTema, type TipoActividad } from '../datos/tipos.ts'
import { avance } from '../motor/avance.ts'
import { diaDeEstudio } from '../motor/dia.ts'
import { esNueva } from '../motor/memoria.ts'
import { tarjetasParaEstudiarTema } from '../motor/sesion.ts'
import { useAhora, useMedidor } from './useMedidor.ts'
import { partesDeTema } from '../datos/fuentes.ts'
import { rangosATexto, unirRangos } from '../ia/indice.ts'
import { Circulo, EtiquetaEstado } from '../piezas/Estado.tsx'
import { Icono } from '../piezas/Icono.tsx'
import { Rectangulito, Rejilla } from '../piezas/Piezas.tsx'
import { CrearConIA, PorRevisar } from './PreguntasIA.tsx'
import { AvisoIA, TextoConMarcas } from './MarcasIA.tsx'

const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : 'No se pudo hacer. Inténtalo de nuevo.')

export default function Tema() {
  const { id, temaId } = useParams()
  const datos = useLiveQuery(async () => {
    const [curso, tema] = await Promise.all([db.cursos.get(id ?? ''), db.temas.get(temaId ?? '')])
    if (!curso || !tema || tema.cursoId !== curso.id) return null
    const tarjetas = (await db.tarjetas.where('temaId').equals(tema.id).toArray()).sort((a, b) => a.creado.localeCompare(b.creado))
    return { curso, tema, tarjetas, otros: (await temasDelCurso(curso.id)).filter((t) => t.id !== tema.id) }
  }, [id, temaId])

  if (datos === undefined) return null
  if (datos === null) {
    return (
      <section className="pantalla">
        <Link to={`/cursos/${id}`} className="enlace-volver">← Volver al curso</Link>
        <div className="tarjeta vacia">Este tema no existe o fue borrado.</div>
      </section>
    )
  }
  return <DetalleTema key={datos.tema.id} {...datos} />
}

type Props = { curso: Curso; tema: TTema; tarjetas: Tarjeta[]; otros: TTema[] }

function DetalleTema({ curso, tema, tarjetas: todas, otros }: Props) {
  // Las preguntas de la IA "por revisar" van en su propia sección; las demás son las aprobadas.
  const tarjetas = todas.filter((t) => t.revision !== 'pendiente')
  const porRevisar = todas.filter((t) => t.revision === 'pendiente')
  const recuerdoDe = useMedidor()
  const ahora = useAhora()
  const a = recuerdoDe ? avance(tarjetas, curso, ahora, recuerdoDe) : undefined
  const pendientes = recuerdoDe ? tarjetasParaEstudiarTema(tarjetas, ahora, recuerdoDe).length : 0

  return (
    <section className="pantalla">
      <Link to={`/cursos/${curso.id}`} className="enlace-volver">← {curso.nombre}</Link>
      <Renombrar tema={tema} />
      {tema.sugeridoPorIA && (
        <div className="pila sugerencias-ia">
          <span className="etiqueta-ia">Sugerido por IA · no está en tus fuentes</span>
          {tema.sugeridoPorIA.motivo && <span className="tenue">Por qué: {tema.sugeridoPorIA.motivo}</span>}
        </div>
      )}
      {a && (
        <div className="avance">
          <Circulo valor={a.porcentaje} nombre="Recuerdas hoy" />
          {a.porcentaje !== null && <span className="tenue sin-margen">Lo que recuerdas hoy</span>}
          <EtiquetaEstado estado={a.estado} />
        </div>
      )}

      {pendientes > 0 ? (
        <Link to={`/sesion?tema=${tema.id}`} className="boton-principal">
          Estudiar este tema ({pendientes} {pendientes === 1 ? 'pregunta' : 'preguntas'})
        </Link>
      ) : (
        <div className="tarjeta vacia">
          {tarjetas.length === 0 ? 'Escribe abajo tu primera pregunta para poder estudiar.' : 'Nada pendiente en este tema por hoy. ¡Bien!'}
        </div>
      )}

      <fieldset className="campo">
        <legend>Enfoque de este tema</legend>
        <div className="opciones">
          {ENFOQUES.map((e) => (
            <button
              type="button"
              key={e.valor}
              className={'chip' + (tema.enfoque === e.valor ? ' activo' : '')}
              aria-pressed={tema.enfoque === e.valor}
              onClick={() => cambiarEnfoque(tema.id, e.valor)}
            >
              {e.nombre}
            </button>
          ))}
        </div>
      </fieldset>

      <FuentesDelTema tema={tema} />
      <CrearConIA tema={tema} />
      <PorRevisar tarjetas={porRevisar} temaId={tema.id} />

      <h2>Preguntas ({tarjetas.length})</h2>
      {tarjetas.map((t, i) => <FilaPregunta key={t.id} tarjeta={t} numero={i + 1} />)}
      <div className="tarjeta">
        <FormPregunta
          titulo="Nueva pregunta"
          boton="Agregar pregunta"
          alGuardar={async (d) => {
            await crearPregunta(tema.id, d)
          }}
          limpiarAlGuardar
        />
      </div>

      <h2>Organizar</h2>
      <Unir tema={tema} otros={otros} />
      {tarjetas.length >= 2 && <Dividir tema={tema} tarjetas={tarjetas} />}
      <Borrar tema={tema} cantidad={todas.length} />
    </section>
  )
}

// Las partes de fuentes asignadas a este tema: es lo que usará la IA para crear preguntas (hito 5).
function FuentesDelTema({ tema }: { tema: TTema }) {
  const fuentesDelTema = useLiveQuery(async () => {
    const lista = await partesDeTema(tema.id)
    const fuentes = new Map((await db.fuentes.bulkGet([...new Set(lista.map((p) => p.fuenteId))])).filter((f) => !!f).map((f) => [f!.id, f!]))
    // Una fila por fuente, con todas sus páginas juntas: "libro.pdf · pp. 3–10, 15".
    return [...fuentes.values()].map((fuente) => ({ fuente, rangos: unirRangos(lista.filter((p) => p.fuenteId === fuente.id).map((p) => ({ desde: p.desde, hasta: p.hasta }))) }))
  }, [tema.id])
  if (!fuentesDelTema) return null
  return (
    <>
      <h2>Fuentes de este tema</h2>
      {fuentesDelTema.length === 0 ? (
        <p className="tenue sin-margen">
          Ninguna todavía. Las páginas se asignan dentro de cada fuente: en los PDF, con el índice de temas por IA (o en “Capítulos”, si es un libro grande); en las
          fotos, eligiendo su tema.
        </p>
      ) : (
        <Rejilla>
          {fuentesDelTema.map(({ fuente, rangos }) => {
            const ruta = `/cursos/${tema.cursoId}/fuentes/${fuente.id}`
            const texto = rangosATexto(rangos)
            return fuente.tipo === 'pdf' ? (
              <Rectangulito key={fuente.id} a={`${ruta}/paginas?ver=${texto.replace(/\s/g, '')}`} icono="documento" titulo={fuente.nombre} detalle={`${/^\d+$/.test(texto) ? 'p.' : 'pp.'} ${texto.replace(/-/g, '–')}`} />
            ) : (
              <Rectangulito key={fuente.id} a={ruta} icono="foto" titulo={fuente.nombre} detalle="Foto" />
            )
          })}
        </Rejilla>
      )}
    </>
  )
}

function Renombrar({ tema }: { tema: TTema }) {
  const [editando, setEditando] = useState(false)
  const [nombre, setNombre] = useState(tema.nombre)
  const [error, setError] = useState('')
  if (!editando) {
    return (
      <div className="titulo-con-accion">
        <h1>{tema.nombre}</h1>
        <button type="button" className="boton-icono" aria-label="Renombrar tema" onClick={() => setEditando(true)}><Icono nombre="lapiz" /></button>
      </div>
    )
  }
  return (
    <form
      className="fila-agregar"
      onSubmit={async (ev) => {
        ev.preventDefault()
        try {
          await renombrarTema(tema.id, nombre)
          setEditando(false)
        } catch (e) {
          setError(mensajeDe(e))
        }
      }}
    >
      <input aria-label="Nombre del tema" value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus />
      <button type="submit" className="boton-secundario boton-corto">Guardar</button>
      {error && <p className="error">{error}</p>}
    </form>
  )
}

const TIPOS_MANUALES: TipoActividad[] = ['pregunta', 'ejercicio', 'explicacion']

function FormPregunta(props: {
  titulo: string
  boton: string
  inicial?: DatosPregunta
  limpiarAlGuardar?: boolean
  alGuardar: (d: DatosPregunta) => Promise<void>
  alCancelar?: () => void
}) {
  const [tipo, setTipo] = useState<TipoActividad>(props.inicial?.tipo ?? 'pregunta')
  const [pregunta, setPregunta] = useState(props.inicial?.pregunta ?? '')
  const [respuesta, setRespuesta] = useState(props.inicial?.respuesta ?? '')
  const [error, setError] = useState('')

  async function guardar(ev: FormEvent) {
    ev.preventDefault()
    try {
      await props.alGuardar({ tipo, pregunta, respuesta })
      setError('')
      if (props.limpiarAlGuardar) {
        setPregunta('')
        setRespuesta('')
      }
    } catch (e) {
      setError(mensajeDe(e))
    }
  }

  return (
    <form className="pila" onSubmit={guardar} noValidate>
      <strong>{props.titulo}</strong>
      <div className="opciones">
        {TIPOS_MANUALES.map((t) => (
          <button type="button" key={t} className={'chip' + (tipo === t ? ' activo' : '')} aria-pressed={tipo === t} onClick={() => setTipo(t)}>
            {NOMBRES_TIPO_ACTIVIDAD[t]}
          </button>
        ))}
      </div>
      <label className="campo">
        <span>{tipo === 'explicacion' ? 'Qué tienes que explicar' : tipo === 'ejercicio' ? 'Enunciado del ejercicio' : 'Pregunta'}</span>
        <textarea rows={3} value={pregunta} onChange={(e) => setPregunta(e.target.value)} placeholder="¿Qué dice la segunda ley de Newton?" />
      </label>
      <label className="campo">
        <span>{tipo === 'ejercicio' ? 'Solución' : 'Respuesta'}</span>
        <textarea rows={3} value={respuesta} onChange={(e) => setRespuesta(e.target.value)} placeholder="F = m · a: la fuerza neta es la masa por la aceleración." />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="fila-botones">
        {props.alCancelar && <button type="button" className="boton-secundario" onClick={props.alCancelar}>Cancelar</button>}
        <button type="submit" className="boton-secundario">{props.boton}</button>
      </div>
    </form>
  )
}

function FilaPregunta({ tarjeta, numero }: { tarjeta: Tarjeta; numero: number }) {
  const [editando, setEditando] = useState(false)
  const [confirmarBorrar, setConfirmarBorrar] = useState(false)
  const nueva = esNueva(tarjeta.memoria)
  const proximo = diaDeEstudio(new Date(tarjeta.memoria.dueAt))

  if (editando) {
    return (
      <div className="tarjeta">
        <FormPregunta
          titulo={`Editar pregunta ${numero}`}
          boton="Guardar cambios"
          inicial={tarjeta}
          alGuardar={async (d) => {
            await editarPregunta(tarjeta.id, d)
            setEditando(false)
          }}
          alCancelar={() => setEditando(false)}
        />
      </div>
    )
  }

  return (
    <div className="tarjeta pila">
      <div className="fila-pregunta">
        <span>
          <strong>{numero}.</strong> <TextoConMarcas texto={tarjeta.pregunta} />
        </span>
        <span className="tenue fila-pregunta-meta">
          {NOMBRES_TIPO_ACTIVIDAD[tarjeta.tipo]} · {nueva ? 'Nueva' : `Próximo repaso: ${fechaLegible(proximo)}`}
        </span>
        <AvisoIA tarjeta={tarjeta} />
      </div>
      {confirmarBorrar ? (
        <div className="fila-botones">
          <button type="button" className="boton-secundario" onClick={() => setConfirmarBorrar(false)}>Cancelar</button>
          <button type="button" className="boton-peligro" onClick={() => borrarPregunta(tarjeta.id)}><Icono nombre="papelera" />Sí, borrar</button>
        </div>
      ) : (
        <div className="fila-botones">
          <button type="button" className="boton-secundario" onClick={() => setEditando(true)}>Editar</button>
          <button type="button" className="boton-peligro-suave" onClick={() => setConfirmarBorrar(true)}><Icono nombre="papelera" />Borrar</button>
        </div>
      )}
    </div>
  )
}

function Unir({ tema, otros }: { tema: TTema; otros: TTema[] }) {
  const navigate = useNavigate()
  const [abierto, setAbierto] = useState(false)
  const [destino, setDestino] = useState('')
  const [error, setError] = useState('')
  if (otros.length === 0) return null
  if (!abierto) return <button type="button" className="boton-secundario" onClick={() => setAbierto(true)}>Unir con otro tema…</button>
  return (
    <div className="tarjeta pila">
      <p className="sin-margen">Las preguntas de “{tema.nombre}” pasarán al tema que elijas, con todo lo que ya recuerdas de ellas. “{tema.nombre}” desaparecerá.</p>
      <label className="campo">
        <span>Unir dentro de</span>
        <select value={destino} onChange={(e) => setDestino(e.target.value)}>
          <option value="">Elige un tema…</option>
          {otros.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
        </select>
      </label>
      {error && <p className="error">{error}</p>}
      <div className="fila-botones">
        <button type="button" className="boton-secundario" onClick={() => setAbierto(false)}>Cancelar</button>
        <button
          type="button"
          className="boton-secundario"
          disabled={!destino}
          onClick={async () => {
            try {
              await unirTemas(tema.id, destino)
              navigate(`/cursos/${tema.cursoId}/temas/${destino}`, { replace: true })
            } catch (e) {
              setError(mensajeDe(e))
            }
          }}
        >
          Unir
        </button>
      </div>
    </div>
  )
}

function Dividir({ tema, tarjetas }: { tema: TTema; tarjetas: Tarjeta[] }) {
  const navigate = useNavigate()
  const [abierto, setAbierto] = useState(false)
  const [elegidas, setElegidas] = useState<string[]>([])
  const [nombre, setNombre] = useState('')
  const [error, setError] = useState('')
  if (!abierto) return <button type="button" className="boton-secundario" onClick={() => setAbierto(true)}>Dividir en dos temas…</button>
  const alternar = (id: string) => setElegidas((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))
  return (
    <div className="tarjeta pila">
      <p className="sin-margen">Marca las preguntas que pasan a un tema nuevo. Se crea justo debajo de “{tema.nombre}”.</p>
      {tarjetas.map((t) => (
        <label key={t.id} className="fila-check">
          <input type="checkbox" checked={elegidas.includes(t.id)} onChange={() => alternar(t.id)} />
          <span>{t.pregunta}</span>
        </label>
      ))}
      <label className="campo">
        <span>Nombre del tema nuevo</span>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} />
      </label>
      {error && <p className="error">{error}</p>}
      <div className="fila-botones">
        <button type="button" className="boton-secundario" onClick={() => setAbierto(false)}>Cancelar</button>
        <button
          type="button"
          className="boton-secundario"
          disabled={elegidas.length === 0 || elegidas.length === tarjetas.length || !nombre.trim()}
          onClick={async () => {
            try {
              const nuevo = await dividirTema(tema.id, elegidas, nombre)
              navigate(`/cursos/${tema.cursoId}/temas/${nuevo}`)
            } catch (e) {
              setError(mensajeDe(e))
            }
          }}
        >
          Dividir
        </button>
      </div>
    </div>
  )
}

function Borrar({ tema, cantidad }: { tema: TTema; cantidad: number }) {
  const navigate = useNavigate()
  const [abierto, setAbierto] = useState(false)
  if (!abierto) return <button type="button" className="boton-peligro-suave" onClick={() => setAbierto(true)}><Icono nombre="papelera" />Borrar tema…</button>
  return (
    <div className="tarjeta peligro">
      <p className="sin-margen">
        Se borra “{tema.nombre}”{cantidad > 0 && <> con sus <strong>{cantidad} {cantidad === 1 ? 'pregunta' : 'preguntas'}</strong> y todo su historial</>}, para siempre. Si solo quieres juntarlo con otro, usa “Unir”.
      </p>
      <div className="fila-botones">
        <button type="button" className="boton-secundario" onClick={() => setAbierto(false)}>Cancelar</button>
        <button
          type="button"
          className="boton-peligro"
          onClick={async () => {
            await borrarTema(tema.id)
            navigate(`/cursos/${tema.cursoId}`, { replace: true })
          }}
        >
          <Icono nombre="papelera" />
          Borrar para siempre
        </button>
      </div>
    </div>
  )
}
