import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { db } from '../datos/db.ts'
import { colaDeHoy, registrarRespuesta } from '../datos/repaso.ts'
import { NOMBRES_NOTA, NOMBRES_TIPO_ACTIVIDAD, type Nota, type Tarjeta } from '../datos/tipos.ts'
import { medidorDeRecuerdo } from '../motor/memoria.ts'
import { AvisoIA, TextoConMarcas } from './MarcasIA.tsx'
import { avanzar, iniciarSesion, pasoActual, tarjetasParaEstudiarTema, type Sesion as TSesion } from '../motor/sesion.ts'

// Sesión simple (hito 4a). Dos modos:
//   /sesion            → repaso de hoy (todos los cursos, con tope)
//   /sesion?tema=ID    → estudiar un tema (lo que le toca + sus preguntas nuevas)
// Cada nota se guarda al momento: si sales a mitad, no pierdes nada.

type Carga = {
  titulo: string
  volver: { texto: string; a: string }
  tarjetas: Map<string, Tarjeta>
  nombres: Map<string, string> // id de tema o curso → nombre
}

async function cargar(temaId: string | null): Promise<{ carga: Carga; ids: string[] }> {
  const [cursos, temas] = await Promise.all([db.cursos.toArray(), db.temas.toArray()])
  const nombres = new Map<string, string>([...cursos.map((c) => [c.id, c.nombre] as const), ...temas.map((t) => [t.id, t.nombre] as const)])
  if (temaId) {
    const tema = temas.find((t) => t.id === temaId)
    const delTema = await db.tarjetas.where('temaId').equals(temaId).toArray()
    const lista = tarjetasParaEstudiarTema(delTema, new Date(), await medidorDeRecuerdo())
    return {
      carga: {
        titulo: tema ? `Estudiar: ${tema.nombre}` : 'Estudiar tema',
        volver: tema ? { texto: 'Volver al tema', a: `/cursos/${tema.cursoId}/temas/${tema.id}` } : { texto: 'Volver a Cursos', a: '/cursos' },
        tarjetas: new Map(lista.map((t) => [t.id, t])),
        nombres,
      },
      ids: lista.map((t) => t.id),
    }
  }
  const cola = await colaDeHoy()
  return {
    carga: { titulo: 'Repaso de hoy', volver: { texto: 'Volver a Hoy', a: '/hoy' }, tarjetas: new Map(cola.hoy.map((e) => [e.tarjeta.id, e.tarjeta])), nombres },
    ids: cola.hoy.map((e) => e.tarjeta.id),
  }
}

export default function Sesion() {
  const [params] = useSearchParams()
  const temaId = params.get('tema')
  const [carga, setCarga] = useState<Carga>()
  const [sesion, setSesion] = useState<TSesion>()
  const [error, setError] = useState('')

  useEffect(() => {
    let vigente = true
    cargar(temaId)
      .then(({ carga, ids }) => {
        if (!vigente) return
        setCarga(carga)
        setSesion(iniciarSesion(ids))
      })
      .catch(() => vigente && setError('No se pudo preparar la sesión. Vuelve a intentarlo.'))
    return () => {
      vigente = false
    }
  }, [temaId])

  if (error) return <p className="error">{error}</p>
  if (!carga || !sesion) return <p className="tenue">Preparando…</p>

  const paso = pasoActual(sesion)
  const total = new Set([...sesion.calificadas.map((c) => c.tarjetaId), ...sesion.pendientes]).size

  return (
    <section className="pantalla">
      <div className="cabecera-sesion">
        <Link to={carga.volver.a} className="enlace-volver">← Salir</Link>
        {paso && <span className="tenue">{Math.min(sesion.calificadas.length + 1, total)} de {total}</span>}
      </div>
      <h1>{carga.titulo}</h1>
      {paso ? (
        <PasoPregunta
          key={`${paso.tarjetaId}-${paso.practica}`}
          tarjeta={carga.tarjetas.get(paso.tarjetaId)!}
          practica={paso.practica}
          lugar={`${carga.nombres.get(carga.tarjetas.get(paso.tarjetaId)!.cursoId) ?? ''} · ${carga.nombres.get(carga.tarjetas.get(paso.tarjetaId)!.temaId) ?? ''}`}
          alTerminar={(nota) => setSesion((s) => (s ? avanzar(s, nota) : s))}
        />
      ) : (
        <Resumen sesion={sesion} volver={carga.volver} />
      )}
    </section>
  )
}

const NOTAS: { nota: Nota; ayuda: string }[] = [
  { nota: 'olvidado', ayuda: 'No la sabía' },
  { nota: 'dificil', ayuda: 'La saqué con esfuerzo' },
  { nota: 'bien', ayuda: 'La sabía' },
  { nota: 'facil', ayuda: 'Sin pensarlo' },
]

function PasoPregunta(props: { tarjeta: Tarjeta; practica: boolean; lugar: string; alTerminar: (nota?: Nota) => void }) {
  const { tarjeta, practica } = props
  // El tiempo de respuesta cuenta desde que la pregunta aparece hasta "Mostrar respuesta".
  const inicio = useRef(0)
  useEffect(() => {
    inicio.current = Date.now()
  }, [])
  const [segundos, setSegundos] = useState<number>()
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  async function calificarCon(nota: Nota) {
    setGuardando(true)
    setError('')
    try {
      await registrarRespuesta({ tarjetaId: tarjeta.id, nota, resultado: nota === 'olvidado' ? 'incorrecta' : 'correcta', segundos })
      props.alTerminar(nota)
    } catch {
      setError('No se pudo guardar tu nota. Vuelve a tocarla.')
      setGuardando(false)
    }
  }

  return (
    <div className="pila">
      <div className="tarjeta tarjeta-pregunta">
        <span className="tenue">{props.lugar} · {NOMBRES_TIPO_ACTIVIDAD[tarjeta.tipo]}</span>
        {practica && <span className="etiqueta-practica">Práctica: la olvidaste hace un rato</span>}
        <AvisoIA tarjeta={tarjeta} />
        <p className="texto-pregunta"><TextoConMarcas texto={tarjeta.pregunta} /></p>
        {segundos !== undefined && (
          <>
            <hr />
            <p className="texto-respuesta"><TextoConMarcas texto={tarjeta.respuesta} /></p>
          </>
        )}
      </div>

      {segundos === undefined ? (
        <>
          <p className="tenue sin-margen">
            {tarjeta.tipo === 'explicacion' ? 'Explícalo en voz alta o por escrito, sin mirar.' : 'Respóndela de memoria antes de mirar.'}
          </p>
          <button type="button" className="boton-principal" onClick={() => setSegundos(Math.round((Date.now() - inicio.current) / 1000))}>
            Mostrar respuesta
          </button>
        </>
      ) : practica ? (
        <button type="button" className="boton-principal" onClick={() => props.alTerminar()}>Listo</button>
      ) : (
        <>
          <p className="tenue sin-margen">¿Cómo te fue?</p>
          <div className="botones-nota">
            {NOTAS.map((n) => (
              <button key={n.nota} type="button" className={`boton-nota nota-${n.nota}`} disabled={guardando} onClick={() => calificarCon(n.nota)}>
                <strong>{NOMBRES_NOTA[n.nota]}</strong>
                <small>{n.ayuda}</small>
              </button>
            ))}
          </div>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}

function Resumen({ sesion, volver }: { sesion: TSesion; volver: Carga['volver'] }) {
  if (sesion.calificadas.length === 0) {
    return (
      <div className="pila">
        <div className="tarjeta vacia">No hay nada pendiente aquí por hoy.</div>
        <Link to={volver.a} className="boton-secundario centrado">{volver.texto}</Link>
      </div>
    )
  }
  const cuenta = (n: Nota) => sesion.calificadas.filter((c) => c.nota === n).length
  return (
    <div className="pila">
      <div className="tarjeta pila">
        <strong>¡Sesión terminada!</strong>
        <span>Respondiste {sesion.calificadas.length} {sesion.calificadas.length === 1 ? 'pregunta' : 'preguntas'}.</span>
        <span className="tenue">
          {NOTAS.map((n) => `${NOMBRES_NOTA[n.nota]}: ${cuenta(n.nota)}`).join(' · ')}
        </span>
        {sesion.practicadas.length > 0 && (
          <span className="tenue">Repasaste otra vez al final {sesion.practicadas.length} que habías olvidado. Volverán mañana.</span>
        )}
      </div>
      <Link to={volver.a} className="boton-principal">{volver.texto}</Link>
    </div>
  )
}
