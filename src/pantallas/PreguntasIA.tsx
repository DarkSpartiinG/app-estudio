import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { aprobarPregunta, aprobarTodas, generarPreguntas, generarPreguntasSinFuentes, piezasDelTema, yaGeneradoSinFuentes, type Pieza } from '../datos/generar.ts'
import { Etiqueta } from '../piezas/Estado.tsx'
import { Icono } from '../piezas/Icono.tsx'
import { borrarPregunta, editarPregunta } from '../datos/temario.ts'
import { NOMBRES_TIPO_ACTIVIDAD, type Tarjeta, type Tema } from '../datos/tipos.ts'
import { PREGUNTAS_POR_TROZO } from '../ia/preguntas.ts'
import { NOMBRES_PROVEEDOR, textoDeError } from '../ia/tipos.ts'
import { solesLegible } from '../ia/precios.ts'
import { useConfirmarPago } from './ConfirmarPago.tsx'
import { AvisoIA, TextoConMarcas } from './MarcasIA.tsx'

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
  if (piezas.length === 0) return tema.sugeridoPorIA ? <CrearSinFuentes tema={tema} hayProveedor={hayProveedor} /> : null // si no, FuentesDelTema ya lo explica

  async function crear(p: Pieza) {
    const clave = `${p.parte.id}:${p.indice}`
    setTrabajando(clave)
    setAviso(undefined)
    try {
      const r = await generarPreguntas(tema.id, p, { confirmarPago, repetir: p.hecha })
      const costo = r.consulta.dePago ? ` Costó ${solesLegible(r.consulta.costoSoles)}.` : ' Fue gratis.'
      setAviso({ tipo: 'ok', texto: `Listo: ${r.creadas} preguntas nuevas con ${NOMBRES_PROVEEDOR[r.consulta.proveedor]}.${costo} Revísalas abajo.` })
    } catch (e) {
      setAviso({ tipo: 'error', texto: textoDeError(e) })
    } finally {
      setTrabajando(undefined)
    }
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

// Tema sugerido por la IA (sin páginas en las fuentes): sus preguntas salen solo del conocimiento de
// la IA. Decisión de Miky: se piden con un botón aparte, con aviso, y todas quedan marcadas.
function CrearSinFuentes({ tema, hayProveedor }: { tema: Tema; hayProveedor: boolean }) {
  const hechas = useLiveQuery(() => yaGeneradoSinFuentes(tema.id), [tema.id])
  const [avisado, setAvisado] = useState(false)
  const [trabajando, setTrabajando] = useState(false)
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string }>()
  const { confirmarPago, aviso: avisoPago } = useConfirmarPago()

  async function crear() {
    setTrabajando(true)
    setAviso(undefined)
    try {
      const r = await generarPreguntasSinFuentes(tema.id, { confirmarPago })
      const costo = r.consulta.dePago ? ` Costó ${solesLegible(r.consulta.costoSoles)}.` : ' Fue gratis.'
      setAviso({ tipo: 'ok', texto: `Listo: ${r.creadas} preguntas, todas marcadas como añadidas por la IA.${costo} Revísalas abajo con cuidado.` })
      setAvisado(false)
    } catch (e) {
      setAviso({ tipo: 'error', texto: textoDeError(e) })
    } finally {
      setTrabajando(false)
    }
  }

  return (
    <>
      <h2>Crear preguntas con IA</h2>
      {!hayProveedor && (
        <p className="tenue sin-margen">
          Para usar la IA, agrega primero una clave en <Link to="/ajustes" className="enlace-volver">Ajustes</Link>.
        </p>
      )}
      {avisado ? (
        <div className="tarjeta pila sugerencias-ia">
          <span className="etiqueta-ia">Nada de esto está en tus fuentes</span>
          <p className="sin-margen">
            Este tema lo sugirió la IA y no tiene páginas de tus fuentes. Sus {PREGUNTAS_POR_TROZO} preguntas saldrán solo del conocimiento de la IA, que
            puede equivocarse, y no hay nada tuyo con qué comprobarlas. Todas quedarán marcadas y "por revisar".
          </p>
          {avisoPago}
          <div className="fila-botones">
            <button type="button" className="boton-secundario" disabled={trabajando} onClick={() => setAvisado(false)}>Cancelar</button>
            <button type="button" className="boton-secundario" disabled={trabajando || !hayProveedor} onClick={crear}>
              {trabajando ? 'Creando…' : 'Entendido, crearlas'}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="boton-secundario" disabled={!hayProveedor} onClick={() => setAvisado(true)}>
          {hechas ? 'Crear más preguntas solo con la IA…' : 'Crear preguntas solo con la IA…'}
        </button>
      )}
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
  const [descartando, setDescartando] = useState(false)
  const [pregunta, setPregunta] = useState(tarjeta.pregunta)
  const [respuesta, setRespuesta] = useState(tarjeta.respuesta)
  const [error, setError] = useState('')
  const o = tarjeta.origenFuente
  const cita = o && fuente ? `${fuente} · ${o.paginas && o.paginas.length > 1 ? `pp. ${o.paginas.join(', ')}` : paginas(o.desde, o.hasta)}` : undefined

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
        {(pregunta + respuesta).includes('[IA]') && (
          <p className="tenue sin-margen">Lo que está entre [IA] y [/IA] lo añadió la IA. Si lo borras o lo corriges, ese trozo deja de resaltarse.</p>
        )}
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
      <Etiqueta tono="ambar">Por revisar</Etiqueta>
      <span className="tenue fila-pregunta-meta">
        {NOMBRES_TIPO_ACTIVIDAD[tarjeta.tipo]}
        {cita && ` · ${cita}`}
      </span>
      <AvisoIA tarjeta={tarjeta} completo />
      <p className="sin-margen texto-pregunta-chica"><TextoConMarcas texto={tarjeta.pregunta} /></p>
      <p className="sin-margen tenue texto-respuesta"><TextoConMarcas texto={tarjeta.respuesta} /></p>
      {descartando ? (
        <>
          <p className="sin-margen">¿Descartar esta pregunta? Se borra para siempre.</p>
          <div className="fila-botones">
            <button type="button" className="boton-secundario" onClick={() => setDescartando(false)}>Cancelar</button>
            <button type="button" className="boton-peligro" onClick={() => borrarPregunta(tarjeta.id)}><Icono nombre="papelera" />Sí, descartar</button>
          </div>
        </>
      ) : (
        <div className="fila-botones">
          <button type="button" className="boton-peligro-suave" onClick={() => setDescartando(true)}><Icono nombre="papelera" />Descartar</button>
          <button type="button" className="boton-secundario" onClick={() => setEditando(true)}>Editar</button>
          <button type="button" className="boton-secundario" onClick={() => aprobarPregunta(tarjeta.id)}>Aprobar</button>
        </div>
      )}
    </div>
  )
}
