import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { colaDeHoy } from '../datos/repaso.ts'
import type { ColaDelDia } from '../motor/cola.ts'

// Versión simple (hito 4a): repaso de hoy de todos los cursos. Los 2 cursos del día,
// el primer paso pequeño y la racha llegan en el hito 7.
export default function Hoy() {
  const [cola, setCola] = useState<ColaDelDia>()
  const [error, setError] = useState('')
  const nuevas = useLiveQuery(() => db.tarjetas.filter((t) => t.memoria.lastReviewAt === null && t.revision !== 'pendiente').count())
  const hayCursos = useLiveQuery(async () => (await db.cursos.count()) > 0)

  useEffect(() => {
    colaDeHoy()
      .then(setCola)
      .catch(() => setError('No se pudo armar el repaso de hoy.'))
  }, [])

  if (error) return <p className="error">{error}</p>
  if (!cola || nuevas === undefined || hayCursos === undefined) return null

  return (
    <section className="pantalla">
      <h1>Hoy</h1>

      {cola.atraso && (
        <div className="tarjeta sugerencia">
          Volviste después de {cola.diasSinEstudiar} días sin estudiar. Hoy va un repaso corto ({cola.tope} minutos como máximo); lo demás se reparte en los próximos días.
        </div>
      )}

      {cola.hoy.length > 0 ? (
        <>
          <p className="tenue sin-margen">
            Te tocan <strong>{cola.hoy.length} {cola.hoy.length === 1 ? 'repaso' : 'repasos'}</strong>, unos {cola.minutosHoy} minutos.
          </p>
          <Link to="/sesion" className="boton-principal">Repasar ahora</Link>
        </>
      ) : (
        <div className="tarjeta vacia">Hoy no tienes repasos pendientes.</div>
      )}

      <h2>Aprender algo nuevo</h2>
      {!hayCursos ? (
        <p className="tenue">Primero crea un curso en <Link to="/cursos" className="enlace-volver">Cursos</Link>, agrégale temas y escribe tus preguntas.</p>
      ) : nuevas > 0 ? (
        <p className="tenue">
          Tienes {nuevas} {nuevas === 1 ? 'pregunta nueva' : 'preguntas nuevas'} sin estudiar. Entra a un curso, elige un tema y toca “Estudiar este tema”.
        </p>
      ) : (
        <p className="tenue">No tienes preguntas nuevas. Entra a un curso y escribe preguntas en un tema.</p>
      )}
      <Link to="/cursos" className="boton-secundario centrado">Ir a Cursos</Link>
    </section>
  )
}
