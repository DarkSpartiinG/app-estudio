import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { diasEntre, hoyISO, ordenarPorExamen, proximoExamen, textoDias } from '../datos/fechas.ts'
import { colaDeHoy } from '../datos/repaso.ts'
import type { Curso } from '../datos/tipos.ts'
import { avance } from '../motor/avance.ts'
import type { ColaDelDia } from '../motor/cola.ts'
import { Circulo } from '../piezas/Estado.tsx'
import { Icono } from '../piezas/Icono.tsx'
import { contar, minutos, unosMinutos } from '../piezas/textos.ts'
import { useAhora, useMedidor } from './useMedidor.ts'

// Versión simple (hito 4a): repaso de hoy de todos los cursos. Los 2 cursos del día,
// el primer paso pequeño y la racha llegan en el hito 7.

const CURSOS_A_LA_VISTA = 3

export default function Hoy() {
  const [cola, setCola] = useState<ColaDelDia>()
  const [error, setError] = useState('')
  const nuevas = useLiveQuery(() => db.tarjetas.filter((t) => t.memoria.lastReviewAt === null && t.revision !== 'pendiente').count())
  const cursos = useLiveQuery(() => db.cursos.toArray())
  // Preguntas distintas que ya respondiste hoy: con lo que falta, dan el avance del círculo.
  const hechas = useLiveQuery(async () => (cola ? new Set((await db.intentos.where('dia').equals(cola.dia).toArray()).map((i) => i.tarjetaId)).size : 0), [cola])

  useEffect(() => {
    colaDeHoy()
      .then(setCola)
      .catch(() => setError('No se pudo armar el repaso de hoy.'))
  }, [])

  if (error) return <p className="error">{error}</p>
  if (!cola || nuevas === undefined || cursos === undefined || hechas === undefined) return null
  const faltan = cola.hoy.length

  return (
    <section className="pantalla">
      <h1>Hoy</h1>

      {cola.atraso && (
        <div className="tarjeta sugerencia">
          Volviste después de {cola.diasSinEstudiar} días sin estudiar. Hoy va un repaso corto ({minutos(cola.tope)} como máximo); lo demás se reparte en los próximos días.
        </div>
      )}

      <div className="tarjetas-hoy">
        {faltan > 0 ? (
          <div className="tarjeta grande principal">
            <div className="tarjeta-cabecera">
              <div>
                <h2>Repaso de hoy</h2>
                <span className="cifra">{contar(faltan, 'repaso', 'repasos')}</span>
                <span className="tenue sin-margen">
                  {unosMinutos(cola.minutosHoy).replace(/^./, (x) => x.toUpperCase())}
                  {hechas > 0 && ` · ya respondiste ${hechas}`}
                </span>
              </div>
              <Circulo valor={Math.round((hechas / (hechas + faltan)) * 100)} nombre="Avance de hoy" grande />
            </div>
            <Link to="/sesion" className="boton-principal">Repasar ahora</Link>
          </div>
        ) : (
          <div className="tarjeta grande principal">
            <div className="tarjeta-cabecera">
              <div>
                <h2>Repaso de hoy</h2>
                <span className="tenue sin-margen">Hoy no tienes repasos pendientes.</span>
              </div>
              {hechas > 0 && <Circulo valor={100} nombre="Avance de hoy" grande />}
            </div>
          </div>
        )}

        <div className="tarjeta grande">
          <div className="tarjeta-cabecera">
            <div>
              <h2>Aprender algo nuevo</h2>
              <span className="tenue sin-margen">
                {cursos.length === 0
                  ? 'Primero crea un curso, agrégale temas y escribe tus preguntas.'
                  : nuevas > 0
                    ? `Tienes ${contar(nuevas, 'pregunta nueva', 'preguntas nuevas')}. Elige un tema y toca “Estudiar este tema”.`
                    : 'No tienes preguntas nuevas. Entra a un curso y escribe preguntas en un tema.'}
              </span>
            </div>
            <span className="recuadro"><Icono nombre="libro" /></span>
          </div>
          <Link to="/cursos" className="boton-secundario centrado">Ir a Cursos</Link>
        </div>
      </div>

      <Atajos cursos={cursos} />
    </section>
  )
}

// Los cursos activos con examen más cercano, para entrar de un toque.
function Atajos({ cursos }: { cursos: Curso[] }) {
  const tarjetas = useLiveQuery(() => db.tarjetas.toArray())
  const recuerdoDe = useMedidor()
  const ahora = useAhora()
  const hoy = hoyISO()
  const cercanos = ordenarPorExamen(cursos.filter((c) => c.estado === 'activo'), hoy).slice(0, CURSOS_A_LA_VISTA)
  if (!tarjetas || cercanos.length === 0) return null
  return (
    <>
      <h2>Tus cursos</h2>
      <ul className="tarjeta lista-temas">
        {cercanos.map((c) => {
          const examen = proximoExamen(c, hoy)
          const dias = examen ? diasEntre(hoy, examen.fecha) : undefined
          return (
            <li key={c.id}>
              <Link to={`/cursos/${c.id}`} className="fila-tema">
                <Circulo valor={recuerdoDe ? avance(tarjetas.filter((t) => t.cursoId === c.id), c, ahora, recuerdoDe).porcentaje : null} nombre="Preparación" />
                <span className="fila-tema-texto">
                  <span className="fila-tema-nombre">{c.nombre}</span>
                  <span className={`fila-tema-datos ${dias !== undefined && dias <= 7 ? 'urgente' : 'tenue'}`}>
                    {examen && dias !== undefined ? `${examen.nombre} ${textoDias(dias)}` : 'Sin examen próximo'}
                  </span>
                </span>
                <Icono nombre="derecha" />
              </Link>
            </li>
          )
        })}
      </ul>
    </>
  )
}
