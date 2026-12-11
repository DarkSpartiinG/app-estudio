import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { diasEntre, hoyISO, ordenarPorExamen, proximoExamen, textoDias } from '../datos/fechas.ts'
import type { Curso } from '../datos/tipos.ts'
import { avance } from '../motor/avance.ts'
import { Circulo, Etiqueta } from '../piezas/Estado.tsx'
import { Icono } from '../piezas/Icono.tsx'
import { useAhora, useMedidor } from './useMedidor.ts'

export default function Cursos() {
  const cursos = useLiveQuery(() => db.cursos.toArray())
  const tarjetas = useLiveQuery(() => db.tarjetas.toArray())
  const recuerdoDe = useMedidor()
  const ahora = useAhora()
  if (!cursos || !tarjetas) return null

  const preparacion = (c: Curso) =>
    recuerdoDe ? avance(tarjetas.filter((t) => t.cursoId === c.id), c, ahora, recuerdoDe).porcentaje : null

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
        activos.map((c) => <TarjetaCurso key={c.id} curso={c} hoy={hoy} preparacion={preparacion(c)} />)
      )}

      {enMantenimiento.length > 0 && (
        <>
          <h2>En mantenimiento</h2>
          <p className="tenue">Cursos terminados. Seguirán en el repaso, con intervalos largos.</p>
          {enMantenimiento.map((c) => <TarjetaCurso key={c.id} curso={c} hoy={hoy} preparacion={preparacion(c)} />)}
        </>
      )}
    </section>
  )
}

function TarjetaCurso({ curso, hoy, preparacion }: { curso: Curso; hoy: string; preparacion: number | null }) {
  const examen = proximoExamen(curso, hoy)
  const dias = examen ? diasEntre(hoy, examen.fecha) : undefined
  return (
    <Link to={`/cursos/${curso.id}`} className="tarjeta enlace tarjeta-curso">
      <Circulo valor={preparacion} nombre="Preparación" conNombre />
      <div className="tarjeta-curso-texto">
        <div className="tarjeta-curso-titulo">
          <strong>{curso.nombre}</strong>
          {curso.ciclo && <Etiqueta>{curso.ciclo}</Etiqueta>}
        </div>
        {curso.estado === 'activo' && (
          <span className={`tarjeta-curso-datos ${dias !== undefined && dias <= 7 ? 'urgente' : 'tenue'}`}>
            {examen && dias !== undefined ? `${examen.nombre} ${textoDias(dias)}` : 'Sin examen próximo'}
          </span>
        )}
      </div>
      <Icono nombre="derecha" />
    </Link>
  )
}
