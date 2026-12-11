import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { borrarCurso, reactivarCurso, terminarCurso } from '../datos/cursos.ts'
import { diasEntre, examenesTerminados, fechaLegible, hoyISO, proximoExamen, textoDias } from '../datos/fechas.ts'
import { NOMBRES_DIFICULTAD, TIPOS_ESTUDIO, type Curso as TCurso } from '../datos/tipos.ts'
import { CursoNoEncontrado } from './FormularioCurso.tsx'
import TemarioCurso from './TemarioCurso.tsx'
import FuentesCurso from './FuentesCurso.tsx'
import { useAhora, useMedidor } from './useMedidor.ts'
import { avance } from '../motor/avance.ts'
import { Circulo } from '../piezas/Estado.tsx'
import { Icono } from '../piezas/Icono.tsx'
import { SeccionPlegable } from '../piezas/Piezas.tsx'
import { useRecordado } from '../piezas/useRecordado.ts'

export default function Curso() {
  const { id } = useParams()
  const curso = useLiveQuery(async () => (await db.cursos.get(id ?? '')) ?? null, [id])
  if (curso === undefined) return null
  if (curso === null) return <CursoNoEncontrado />
  return <DetalleCurso key={curso.id} curso={curso} />
}

function DetalleCurso({ curso }: { curso: TCurso }) {
  const hoy = hoyISO()
  const activo = curso.estado === 'activo'
  const recuerdoDe = useMedidor()
  const ahora = useAhora()
  const tarjetas = useLiveQuery(() => db.tarjetas.where('cursoId').equals(curso.id).toArray(), [curso.id])
  const preparacion = recuerdoDe && tarjetas ? avance(tarjetas, curso, ahora, recuerdoDe).porcentaje : null
  const tipos = TIPOS_ESTUDIO.filter((t) => curso.tipos.includes(t.valor)).map((t) => t.nombre).join(', ')
  const examen = proximoExamen(curso, hoy)
  const [datosAbiertos, setDatosAbiertos] = useRecordado(`datos-curso:${curso.id}`, false)

  // Arriba lo que más se usa: las fuentes y los temas. Los datos y los exámenes van plegados, al final.
  return (
    <section className="pantalla">
      <Link to="/cursos" className="enlace-volver">← Volver a Cursos</Link>
      <div className="titulo-con-circulo">
        <div>
          <h1>{curso.nombre}</h1>
          <p className="tenue sin-margen">
            {!activo && 'En mantenimiento · '}
            {examen ? `${examen.nombre} ${textoDias(diasEntre(hoy, examen.fecha))}` : 'Sin examen próximo'}
          </p>
        </div>
        <Circulo valor={preparacion} nombre="Preparación" conNombre />
      </div>

      {activo && examenesTerminados(curso, hoy) && (
        <div className="tarjeta sugerencia">
          <span>Ya pasaron todos los exámenes de este curso. ¿Lo pasas a mantenimiento?</span>
          <button className="boton-secundario" onClick={() => terminarCurso(curso.id)}>Terminar curso</button>
        </div>
      )}

      <FuentesCurso curso={curso} />
      <TemarioCurso curso={curso} />

      <SeccionPlegable titulo="Datos del curso" abierta={datosAbiertos} alAlternar={() => setDatosAbiertos(!datosAbiertos)}>
        <div className="tarjeta datos">
          <Dato nombre="Estado" valor={`${activo ? 'Activo' : 'En mantenimiento'}${curso.ciclo && ` · Ciclo ${curso.ciclo}`}`} />
          <Dato nombre="Tipo de estudio" valor={tipos} />
          <Dato nombre="Dificultad" valor={`${curso.dificultad} · ${NOMBRES_DIFICULTAD[curso.dificultad]}`} />
          <Dato nombre="Horas por semana" valor={String(curso.horasSemana).replace('.', ',')} />
          <Dato nombre="Meta de recuerdo" valor={`${Math.round(curso.metaRecuerdo * 100)}%`} />
          <Dato nombre="Preparación (lo que recuerdas hoy)" valor={<Circulo valor={preparacion} nombre="Preparación" />} />
        </div>

        <strong>Fechas de examen</strong>
        <div className="tarjeta">
          {curso.examenes.length === 0 ? (
            <p className="tenue sin-margen">Sin fechas de examen. Puedes agregarlas con “Editar”.</p>
          ) : (
            <ul className="lista-examenes">
              {curso.examenes.map((e) => {
                const dias = diasEntre(hoy, e.fecha)
                return (
                  <li key={e.id} className={dias < 0 ? 'pasado' : undefined}>
                    <strong>{e.nombre}</strong>
                    <span>{fechaLegible(e.fecha)}</span>
                    <span className={dias >= 0 && dias <= 7 ? 'urgente' : 'tenue'}>{textoDias(dias)}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <Link to={`/cursos/${curso.id}/editar`} className="boton-principal">Editar curso</Link>

        {activo ? (
          <button className="boton-secundario" onClick={() => terminarCurso(curso.id)}>
            Terminar curso (pasar a mantenimiento)
          </button>
        ) : (
          <button className="boton-secundario" onClick={() => reactivarCurso(curso.id)}>Reactivar curso</button>
        )}

        {activo && <ZonaBorrar curso={curso} />}
      </SeccionPlegable>
    </section>
  )
}

function Dato({ nombre, valor }: { nombre: string; valor: ReactNode }) {
  return (
    <div className="dato">
      <span className="tenue">{nombre}</span>
      <span>{valor}</span>
    </div>
  )
}

// Borrar pide escribir el nombre del curso, para que no pase por accidente.
function ZonaBorrar({ curso }: { curso: TCurso }) {
  const navigate = useNavigate()
  const [abierta, setAbierta] = useState(false)
  const [texto, setTexto] = useState('')
  const normalizar = (s: string) => s.trim().toLocaleLowerCase('es')
  const coincide = normalizar(texto) === normalizar(curso.nombre)

  if (!abierta) {
    return (
      <button className="boton-peligro-suave" onClick={() => setAbierta(true)}><Icono nombre="papelera" />Borrar curso…</button>
    )
  }

  return (
    <div className="tarjeta peligro">
      <p className="sin-margen">
        Esto borra el curso <strong>{curso.nombre}</strong> para siempre. Si solo lo terminaste, mejor usa “Terminar curso”.
      </p>
      <label className="campo">
        <span>Escribe el nombre del curso para confirmar</span>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={curso.nombre} autoFocus />
      </label>
      <div className="fila-botones">
        <button className="boton-secundario" onClick={() => { setAbierta(false); setTexto('') }}>Cancelar</button>
        <button
          className="boton-peligro"
          disabled={!coincide}
          onClick={async () => {
            await borrarCurso(curso.id)
            navigate('/cursos', { replace: true })
          }}
        >
          <Icono nombre="papelera" />
          Borrar para siempre
        </button>
      </div>
    </div>
  )
}
