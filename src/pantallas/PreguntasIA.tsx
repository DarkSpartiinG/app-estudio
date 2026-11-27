import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { aprobarPregunta, aprobarTodas, generarPreguntas, piezasDelTema, type Pieza } from '../datos/generar.ts'
import { borrarPregunta, editarPregunta } from '../datos/temario.ts'
import { NOMBRES_TIPO_ACTIVIDAD, type Tarjeta, type Tema } from '../datos/tipos.ts'
import { PREGUNTAS_POR_TROZO } from '../ia/preguntas.ts'
import { NOMBRES_PROVEEDOR } from '../ia/tipos.ts'
import { solesLegible } from '../ia/precios.ts'
import { useConfirmarPago } from './ConfirmarPago.tsx'

const paginas = (d: number, h: number) => (d === h ? `p. ${d}` : `pp. ${d}–${h}`)

// Crear preguntas con IA desde las fuentes del tema: una consulta por pieza (sección), solo
// cuando Miky lo pide (decisión 4). Lo ya creado queda marcado y no se repite sin querer.
export function CrearConIA({ tema }: { tema: Tema }) {
  const hayProveedor = useLiveQuery(async () => (await db.proveedores.filter((p) => !!p.clave).count()) > 0)
  // Se recalcula cuando cambian las partes asignadas o lo ya generado.
  const firma = useLiveQuery(async () => `${await db.partes.where('temaIds').equals(tema.id).count()}:${await db.generaciones.where('temaId').equals(tema.id).count()}`, [tema.id])
  const [piezas, setPiezas] = useState<Pieza[]>()
  const [trabajando, setTrabajando] = useState<string>()
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string }>()
  const { confirmarPago, aviso: avisoPago } = useConfirmarPago()

  useEffect(() => {
    if (firma === undefined) return
    let vigente = true
    piezasDelTema(tema.id).then((p) => vigente && setPiezas(p))
    return () => {
      vigente = false
    }
  }, [tema.id, firma])

  if (!piezas || hayProveedor === undefined) return null
  if (piezas.length === 0) return null // sin fuentes asignadas: FuentesDelTema ya lo explica

  async function crear(p: Pieza) {
    const clave = `${p.parte.id}:${p.indice}`
    setTrabajando(clave)
    setAviso(undefined)
    try {
      const r = await generarPreguntas(tema.id, p, { confirmarPago, repetir: p.hecha })
      const costo = r.consulta.dePago ? ` Costó ${solesLegible(r.consulta.costoSoles)}.` : ' Fue gratis.'
      setAviso({ tipo: 'ok', texto: `Listo: ${r.creadas} preguntas nuevas con ${NOMBRES_PROVEEDOR[r.consulta.proveedor]}.${costo} Revísalas abajo.` })
    } catch (e) {
      setAviso({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudieron crear las preguntas.' })
    }
    setTrabajando(undefined)
  }

  const faltan = piezas.filter((p) => !p.hecha).length
  return (
    <>
      <h2>Crear preguntas con IA</h2>
      {!hayProveedor && (
        <p className="tenue sin-margen">
          Para usar la IA, agrega primero una clave en <Link to="/ajustes" className="enlace-volver">Ajustes</Link>.
        </p>
      )}
      <p className="tenue sin-margen">
        Cada botón hace una consulta con una parte de tus fuentes y crea {PREGUNTAS_POR_TROZO} preguntas "por revisar". Faltan {faltan} de {piezas.length}.
      </p>
      {avisoPago}
      {piezas.map((p) => {
        const clave = `${p.parte.id}:${p.indice}`
        return (
          <div key={clave} className="tarjeta fila-pieza">
            <span className="fila-pieza-texto">
              <strong>{p.parte.titulo}</strong>
              <span className="tenue">
                {p.fuenteNombre} · {paginas(p.trozo.desde, p.trozo.hasta)}
                {p.hecha && ' · ya creadas'}
              </span>
            </span>
            <button type="button" className="boton-secundario boton-corto" disabled={!hayProveedor || trabajando !== undefined} onClick={() => crear(p)}>
              {trabajando === clave ? 'Creando…' : p.hecha ? 'Crear otra vez' : 'Crear'}
            </button>
          </div>
        )
      })}
      {aviso && <p className={aviso.tipo === 'ok' ? 'exito' : 'error'} role="status">{aviso.texto}</p>}
    </>
  )
}

// Preguntas de la IA esperando revisión (decisión 6): aprobar, editar o descartar.
export function PorRevisar({ tarjetas, temaId }: { tarjetas: Tarjeta[]; temaId: string }) {
  const fuentes = useLiveQuery(async () => new Map((await db.fuentes.toArray()).map((f) => [f.id, f.nombre])))
  if (tarjetas.length === 0 || !fuentes) return null
  return (
    <>
      <h2>Por revisar ({tarjetas.length})</h2>
      <p className="tenue sin-margen">Las creó la IA. No entran a tu repaso hasta que las apruebes. Corrige lo que esté mal antes de aprobar.</p>
      <button type="button" className="boton-secundario" onClick={() => aprobarTodas(temaId)}>Aprobar todas ({tarjetas.length})</button>
      {tarjetas.map((t) => <FilaRevision key={t.id} tarjeta={t} fuente={t.origenFuente ? (fuentes.get(t.origenFuente.fuenteId) ?? 'Fuente borrada') : undefined} />)}
    </>
  )
}

function FilaRevision({ tarjeta, fuente }: { tarjeta: Tarjeta; fuente?: string }) {
  const [editando, setEditando] = useState(false)
  const [pregunta, setPregunta] = useState(tarjeta.pregunta)
  const [respuesta, setRespuesta] = useState(tarjeta.respuesta)
  const [error, setError] = useState('')
  const cita = tarjeta.origenFuente && fuente ? `${fuente} · ${paginas(tarjeta.origenFuente.desde, tarjeta.origenFuente.hasta)}` : undefined

  if (editando) {
    return (
      <div className="tarjeta pila">
        <label className="campo">
          <span>Pregunta</span>
          <textarea rows={3} value={pregunta} onChange={(e) => setPregunta(e.target.value)} />
        </label>
        <label className="campo">
          <span>Respuesta</span>
          <textarea rows={4} value={respuesta} onChange={(e) => setRespuesta(e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="fila-botones">
          <button type="button" className="boton-secundario" onClick={() => setEditando(false)}>Cancelar</button>
          <button
            type="button"
            className="boton-secundario"
            onClick={async () => {
              try {
                await editarPregunta(tarjeta.id, { tipo: tarjeta.tipo, pregunta, respuesta })
                setEditando(false)
              } catch (e) {
                setError(e instanceof Error ? e.message : 'No se pudo guardar.')
              }
            }}
          >
            Guardar
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="tarjeta pila">
      <span className="tenue fila-pregunta-meta">
        {NOMBRES_TIPO_ACTIVIDAD[tarjeta.tipo]}
        {cita && ` · ${cita}`}
      </span>
      <p className="sin-margen texto-pregunta-chica">{tarjeta.pregunta}</p>
      <p className="sin-margen tenue texto-respuesta">{tarjeta.respuesta}</p>
      <div className="fila-botones">
        <button type="button" className="boton-peligro-suave" onClick={() => borrarPregunta(tarjeta.id)}>Descartar</button>
        <button type="button" className="boton-secundario" onClick={() => setEditando(true)}>Editar</button>
        <button type="button" className="boton-secundario" onClick={() => aprobarPregunta(tarjeta.id)}>Aprobar</button>
      </div>
    </div>
  )
}
