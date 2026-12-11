import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, nuevoId } from '../datos/db.ts'
import { crearCurso, editarCurso, type DatosCurso } from '../datos/cursos.ts'
import { NOMBRES_DIFICULTAD, TIPOS_ESTUDIO, type Curso, type Dificultad, type Examen, type TipoEstudio } from '../datos/tipos.ts'
import { Icono } from '../piezas/Icono.tsx'

const DIFICULTADES: Dificultad[] = [1, 2, 3, 4, 5]

// Sirve para crear (/cursos/nuevo) y para editar (/cursos/:id/editar).
export default function FormularioCurso() {
  const { id } = useParams()
  // undefined = cargando; null = no existe.
  const curso = useLiveQuery(async () => (id ? ((await db.cursos.get(id)) ?? null) : null), [id])

  if (id && curso === undefined) return <p className="tenue">Cargando…</p>
  if (id && curso === null) return <CursoNoEncontrado />
  return <Formulario key={curso?.id ?? 'nuevo'} curso={curso ?? undefined} />
}

export function CursoNoEncontrado() {
  return (
    <section className="pantalla">
      <Link to="/cursos" className="enlace-volver">← Volver a Cursos</Link>
      <div className="tarjeta vacia">Este curso no existe o fue borrado.</div>
    </section>
  )
}

function Formulario({ curso }: { curso?: Curso }) {
  const navigate = useNavigate()
  const [nombre, setNombre] = useState(curso?.nombre ?? '')
  const [ciclo, setCiclo] = useState(curso?.ciclo ?? '')
  const [tipos, setTipos] = useState<TipoEstudio[]>(curso?.tipos ?? [])
  const [dificultad, setDificultad] = useState<Dificultad>(curso?.dificultad ?? 3)
  const [horas, setHoras] = useState(String(curso?.horasSemana ?? 4))
  const [meta, setMeta] = useState(Math.round((curso?.metaRecuerdo ?? 0.9) * 100))
  const [examenes, setExamenes] = useState<Examen[]>(curso?.examenes ?? [])
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)

  function alternarTipo(t: TipoEstudio) {
    setTipos((actual) => (actual.includes(t) ? actual.filter((x) => x !== t) : [...actual, t]))
  }

  function cambiarExamen(i: number, cambio: Partial<Examen>) {
    setExamenes((lista) => lista.map((e, j) => (j === i ? { ...e, ...cambio } : e)))
  }

  function agregarExamen() {
    const sugeridos = ['Parcial', 'Final', 'Sustitutorio']
    const nombreSugerido = sugeridos.find((s) => !examenes.some((e) => e.nombre === s)) ?? ''
    setExamenes((lista) => [...lista, { id: nuevoId(), nombre: nombreSugerido, fecha: '' }])
  }

  async function guardar(ev: FormEvent) {
    ev.preventDefault()
    const horasNum = Number(horas.replace(',', '.'))
    const nombreLimpio = nombre.trim()
    if (!nombreLimpio) return setError('Escribe el nombre del curso.')
    if (tipos.length === 0) return setError('Elige al menos un tipo de estudio.')
    if (!Number.isFinite(horasNum) || horasNum < 0.5 || horasNum > 60) {
      return setError('Las horas por semana deben estar entre 0,5 y 60.')
    }
    const examenesLimpios = examenes.map((e) => ({ ...e, nombre: e.nombre.trim() }))
    if (examenesLimpios.some((e) => !e.nombre || !e.fecha)) {
      return setError('Cada examen necesita nombre y fecha (o quítalo con ✕).')
    }

    const datos: DatosCurso = {
      nombre: nombreLimpio,
      ciclo: ciclo.trim(),
      tipos: TIPOS_ESTUDIO.map((t) => t.valor).filter((t) => tipos.includes(t)),
      dificultad,
      horasSemana: horasNum,
      metaRecuerdo: meta / 100,
      examenes: [...examenesLimpios].sort((a, b) => a.fecha.localeCompare(b.fecha)),
    }
    setGuardando(true)
    try {
      if (curso) {
        await editarCurso(curso.id, datos)
        navigate(`/cursos/${curso.id}`, { replace: true })
      } else {
        const id = await crearCurso(datos)
        navigate(`/cursos/${id}`, { replace: true })
      }
    } catch {
      setError('No se pudo guardar. Inténtalo de nuevo.')
      setGuardando(false)
    }
  }

  const volver = curso ? `/cursos/${curso.id}` : '/cursos'

  return (
    <form className="pantalla" onSubmit={guardar} noValidate>
      <Link to={volver} className="enlace-volver">← Volver</Link>
      <h1>{curso ? 'Editar curso' : 'Nuevo curso'}</h1>

      <label className="campo">
        <span>Nombre</span>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Cálculo Integral" autoFocus={!curso} />
      </label>

      <label className="campo">
        <span>Ciclo <em className="tenue-inline">(opcional)</em></span>
        <input value={ciclo} onChange={(e) => setCiclo(e.target.value)} placeholder="2026-2" />
      </label>

      <fieldset className="campo">
        <legend>Tipo de estudio <em className="tenue-inline">(puedes marcar varios)</em></legend>
        <div className="opciones">
          {TIPOS_ESTUDIO.map((t) => (
            <button
              type="button"
              key={t.valor}
              className={'chip' + (tipos.includes(t.valor) ? ' activo' : '')}
              aria-pressed={tipos.includes(t.valor)}
              onClick={() => alternarTipo(t.valor)}
            >
              {t.nombre}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="campo">
        <legend>¿Qué tan difícil lo sientes? <strong>{NOMBRES_DIFICULTAD[dificultad]}</strong></legend>
        <div className="segmentos">
          {DIFICULTADES.map((d) => (
            <button
              type="button"
              key={d}
              className={'segmento' + (d === dificultad ? ' activo' : '')}
              aria-pressed={d === dificultad}
              aria-label={`${d}: ${NOMBRES_DIFICULTAD[d]}`}
              onClick={() => setDificultad(d)}
            >
              {d}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="campo">
        <span>Horas por semana que quieres darle</span>
        <input inputMode="decimal" value={horas} onChange={(e) => setHoras(e.target.value)} />
      </label>

      <fieldset className="campo">
        <legend>Fechas de examen</legend>
        {examenes.length === 0 && <p className="tenue">Todavía no hay fechas de examen.</p>}
        {/* Cada examen es un bloque: nombre y ✕ arriba, fecha abajo a todo el ancho,
            para que en el celular la fecha no corte el año ni se monte sobre otra fila. */}
        {examenes.map((e, i) => (
          <div className="fila-examen" key={e.id}>
            <input
              className="examen-nombre"
              aria-label="Nombre del examen"
              value={e.nombre}
              onChange={(ev) => cambiarExamen(i, { nombre: ev.target.value })}
              placeholder="Parcial"
            />
            <input
              className="examen-fecha"
              aria-label="Fecha del examen"
              type="date"
              value={e.fecha}
              onChange={(ev) => cambiarExamen(i, { fecha: ev.target.value })}
            />
            <button
              type="button"
              className="boton-icono"
              aria-label={`Quitar ${e.nombre || 'examen'}`}
              onClick={() => setExamenes((lista) => lista.filter((_, j) => j !== i))}
            >
              <Icono nombre="cerrar" />
            </button>
          </div>
        ))}
        <button type="button" className="boton-secundario" onClick={agregarExamen}>+ Agregar examen</button>
      </fieldset>

      <label className="campo">
        <span>Meta de recuerdo: <strong>{meta}%</strong></span>
        <input type="range" min={80} max={97} step={1} value={meta} onChange={(e) => setMeta(Number(e.target.value))} />
        <small className="tenue">
          Qué parte de lo estudiado intentará la app que recuerdes. Más alto significa más repasos. Lo normal es 90%.
        </small>
      </label>

      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" className="boton-principal" disabled={guardando}>
        {curso ? 'Guardar cambios' : 'Crear curso'}
      </button>
    </form>
  )
}
