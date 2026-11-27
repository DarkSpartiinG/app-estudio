import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { diasEntre, hoyISO, ordenarPorExamen, proximoExamen, textoDias } from '../datos/fechas.ts'
import type { Curso } from '../datos/tipos.ts'

export default function Cursos() {
  const cursos = useLiveQuery(() => db.cursos.toArray())
  if (!cursos) return null

  const hoy = hoyISO()
  const activos = ordenarPorExamen(cursos.filter((c) => c.estado === 'activo'), hoy)
  // Los terminados: el ciclo más reciente primero.
  const enMantenimiento = cursos
    .filter((c) => c.estado === 'mantenimiento')
    .sort((a, b) => b.ciclo.localeCompare(a.ciclo) || a.nombre.localeCompare(b.nombre, 'es'))

  return (
    <section className="pantalla">
      <h1>Cursos</h1>
      <Link to="/cursos/nuevo" className="boton-principal">+ Nuevo curso</Link>

      <h2>Activos</h2>
      {activos.length === 0 ? (
        <div className="tarjeta vacia">Todavía no tienes cursos activos. Crea el primero con el botón de arriba.</div>
      ) : (
        activos.map((c) => <TarjetaCurso key={c.id} curso={c} hoy={hoy} />)
      )}

      {enMantenimiento.length > 0 && (
        <>
          <h2>En mantenimiento</h2>
          <p className="tenue">Cursos terminados. Seguirán en el repaso, con intervalos largos.</p>
          {enMantenimiento.map((c) => <TarjetaCurso key={c.id} curso={c} hoy={hoy} />)}
        </>
      )}
    </section>
  )
}

function TarjetaCurso({ curso, hoy }: { curso: Curso; hoy: string }) {
  const examen = proximoExamen(curso, hoy)
  const dias = examen ? diasEntre(hoy, examen.fecha) : undefined
  return (
    <Link to={`/cursos/${curso.id}`} className="tarjeta enlace tarjeta-curso">
      <div className="tarjeta-curso-titulo">
        <strong>{curso.nombre}</strong>
        {curso.ciclo && <span className="etiqueta">{curso.ciclo}</span>}
      </div>
      <div className="tarjeta-curso-datos tenue">
        <span>Preparación: —</span>
        {curso.estado === 'activo' && (
          <span className={dias !== undefined && dias <= 7 ? 'urgente' : undefined}>
            {examen && dias !== undefined ? `${examen.nombre} ${textoDias(dias)}` : 'Sin examen próximo'}
          </span>
        )}
      </div>
    </Link>
  )
}
