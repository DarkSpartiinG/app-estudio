import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { carpetasDelCurso, crearCarpeta, moverFuentes, repartirFuentes } from '../datos/carpetas.ts'
import { guardarOrdenFuentes, leerOrdenFuentes, ordenarFuentes, ORDENES_FUENTES, seEstaLeyendo, subirImagen, subirPdf, type OrdenFuentes } from '../datos/fuentes.ts'
import { NOMBRES_ESTADO_FUENTE, type Carpeta, type Curso, type Fuente } from '../datos/tipos.ts'
import { leerPdfEnNavegador, reducirImagen, tamanoLegible } from '../fuentes/navegador.ts'
import { Icono } from '../piezas/Icono.tsx'
import { FilaNombre, Rectangulito, RectangulitoMarcable, Rejilla } from '../piezas/Piezas.tsx'
import { useRecordado } from '../piezas/useRecordado.ts'

// Fuentes del curso, como en un administrador de archivos: el botón de subir siempre arriba, después
// las carpetas y cada fuente suelta como un rectangulito. Con "carpeta", muestra solo lo de esa
// carpeta y lo que se sube queda dentro de ella.

const FUENTES_A_LA_VISTA = 6
const SIN_CARPETA = 'sin-carpeta'

type Progreso = { nombre: string; hechas: number; total: number }

export default function FuentesCurso({ curso, carpeta }: { curso: Curso; carpeta?: Carpeta }) {
  const orden = useLiveQuery(leerOrdenFuentes)
  const sinOrdenar = useLiveQuery(() => db.fuentes.where('cursoId').equals(curso.id).toArray(), [curso.id])
  const carpetas = useLiveQuery(() => carpetasDelCurso(curso.id), [curso.id])
  const reparto = sinOrdenar && carpetas ? repartirFuentes(sinOrdenar, carpetas) : undefined
  const fuentes = reparto && orden ? ordenarFuentes(carpeta ? (reparto.porCarpeta.get(carpeta.id) ?? []) : reparto.sueltas, orden) : undefined
  const [creando, setCreando] = useState(false)
  const [moviendo, setMoviendo] = useState(false)
  const [todas, setTodas] = useRecordado(`fuentes-todas:${curso.id}`, false)
  const [progreso, setProgreso] = useState<Progreso>()
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string }>()
  const [espacio, setEspacio] = useState<{ usado: number; libre: number }>()
  const entrada = useRef<HTMLInputElement>(null)
  const ocupado = progreso !== undefined

  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => e.quota && setEspacio({ usado: e.usage ?? 0, libre: e.quota - (e.usage ?? 0) })).catch(() => {})
  }, [sinOrdenar?.length])

  async function elegir(ev: ChangeEvent<HTMLInputElement>) {
    const archivos = [...(ev.target.files ?? [])]
    ev.target.value = ''
    if (archivos.length === 0) return
    setAviso(undefined)
    let listos = 0
    const errores: string[] = []
    for (const a of archivos) {
      try {
        if (a.type === 'application/pdf' || /\.pdf$/i.test(a.name)) {
          setProgreso({ nombre: a.name, hechas: 0, total: 0 })
          let ultimo = 0
          const id = await subirPdf(curso.id, a, a.name, leerPdfEnNavegador, (hechas, total) => {
            // Se actualiza la barra cada 10 páginas, para no frenar la lectura.
            if (hechas - ultimo >= 10 || hechas === total) {
              ultimo = hechas
              setProgreso({ nombre: a.name, hechas, total })
            }
          }, undefined, carpeta?.id)
          const f = await db.fuentes.get(id)
          if (f?.estado === 'error') errores.push(`${a.name}: ${f.error}`)
          else listos++
        } else if (a.type.startsWith('image/')) {
          setProgreso({ nombre: a.name, hechas: 0, total: 1 })
          await subirImagen(curso.id, a, a.name, reducirImagen, undefined, carpeta?.id)
          listos++
        } else {
          errores.push(`${a.name}: solo se aceptan PDF y fotos.`)
        }
      } catch (e) {
        errores.push(`${a.name}: ${e instanceof Error ? e.message : 'no se pudo guardar'}${esSinEspacio(e) ? ' (no queda espacio en el dispositivo)' : ''}.`)
      }
    }
    setProgreso(undefined)
    if (errores.length) setAviso({ tipo: 'error', texto: errores.join(' ') })
    else setAviso({ tipo: 'ok', texto: `Listo: ${listos} ${listos === 1 ? 'fuente guardada' : 'fuentes guardadas'}.` })
  }

  if (!fuentes || !reparto || !carpetas || !sinOrdenar) return null
  const total = carpeta ? fuentes.length : sinOrdenar.length
  const hayCarpetas = !carpeta && carpetas.length > 0
  // Dentro de una carpeta se ven todas; en el curso, las primeras.
  const visibles = carpeta || todas ? fuentes : fuentes.slice(0, FUENTES_A_LA_VISTA)

  return (
    <div className="pila">
      <div className="titulo-seccion">
        <h2>Fuentes{total > 0 && <span className="cuenta">{total}</span>}</h2>
        <button type="button" className="boton-secundario boton-corto" disabled={ocupado} onClick={() => entrada.current?.click()}>
          + Subir PDF o fotos
        </button>
      </div>
      <input ref={entrada} type="file" accept="application/pdf,.pdf,image/*" multiple hidden onChange={elegir} />
      {progreso && (
        <div className="tarjeta pila" role="status">
          <span>
            Guardando <strong>{progreso.nombre}</strong>
            {progreso.total > 1 && ` · leyendo página ${progreso.hechas} de ${progreso.total}`}
          </span>
          <progress max={progreso.total || 1} value={progreso.total ? progreso.hechas : undefined} />
          <small className="tenue">No cierres la app mientras se lee. Un libro grande puede tardar un minuto.</small>
        </div>
      )}
      {aviso && <p className={aviso.tipo === 'ok' ? 'exito' : 'error'} role="status">{aviso.texto}</p>}
      <div className="acciones">
        {!moviendo && !carpeta && !creando && <button type="button" className="boton-discreto" onClick={() => setCreando(true)}><Icono nombre="mas" />Nueva carpeta</button>}
        {!moviendo && fuentes.length > 0 && carpetas.length > 0 && <button type="button" className="boton-discreto" onClick={() => setMoviendo(true)}><Icono nombre="mover" />Mover…</button>}
        {fuentes.length > 1 && (
          <label className="ordenar discreto">
            <span className="solo-lector">Ordenar:</span>
            <select value={orden} onChange={(e) => guardarOrdenFuentes(e.target.value as OrdenFuentes)}>
              {ORDENES_FUENTES.map((o) => <option key={o.valor} value={o.valor}>{o.nombre}</option>)}
            </select>
          </label>
        )}
      </div>
      {creando && <FilaNombre etiqueta="Nombre de la carpeta" boton="Crear" alGuardar={(nombre) => crearCarpeta(curso.id, nombre)} alCerrar={() => setCreando(false)} />}
      {total === 0 && !ocupado && (
        <div className="tarjeta vacia">
          {carpeta ? 'Esta carpeta está vacía. Sube algo aquí o, desde el curso, toca “Mover…”.' : 'Sube los PDF y fotos de este curso. Se guardan solo en este dispositivo.'}
        </div>
      )}
      {hayCarpetas && !moviendo && (
        <Rejilla>
          {carpetas.map((c) => (
            <Rectangulito key={c.id} a={`/cursos/${curso.id}/carpetas/${c.id}`} icono="carpeta" titulo={c.nombre} detalle={cuantosArchivos(reparto.porCarpeta.get(c.id)?.length ?? 0)} />
          ))}
        </Rejilla>
      )}
      {moviendo && <MoverFuentes fuentes={fuentes} destinos={carpetas.filter((c) => c.id !== carpeta?.id)} dentro={!!carpeta} alTerminar={() => setMoviendo(false)} />}
      {fuentes.length > 0 && !moviendo && (
        <Rejilla>
          {visibles.map((f) => (
            <Rectangulito
              key={f.id}
              a={`/cursos/${curso.id}/fuentes/${f.id}`}
              icono={f.tipo === 'pdf' ? 'documento' : 'foto'}
              titulo={f.nombre}
              detalle={detalleDe(f)}
              alerta={alertaDe(f)}
            />
          ))}
        </Rejilla>
      )}
      {!carpeta && !moviendo && fuentes.length > FUENTES_A_LA_VISTA && (
        <button type="button" className="boton-enlace" onClick={() => setTodas(!todas)}>{todas ? 'Ver menos' : `Ver las ${fuentes.length} fuentes${hayCarpetas ? ' sueltas' : ''}`}</button>
      )}
      {espacio && (
        <small className="tenue">
          Espacio usado por la app: {tamanoLegible(espacio.usado)} · disponible: {tamanoLegible(espacio.libre)}
        </small>
      )}
    </div>
  )
}

// Marcar varias fuentes y elegir a dónde van.
function MoverFuentes({ fuentes, destinos, dentro, alTerminar }: { fuentes: Fuente[]; destinos: Carpeta[]; dentro: boolean; alTerminar: () => void }) {
  const [marcadas, setMarcadas] = useState<string[]>([])
  const [destino, setDestino] = useState('')
  const [error, setError] = useState('')
  // Solo cuentan las que siguen en la lista.
  const elegidas = fuentes.filter((f) => marcadas.includes(f.id)).map((f) => f.id)
  return (
    <>
      <div className="tarjeta pila">
        <strong>{elegidas.length === 0 ? 'Marca las fuentes que quieres mover' : elegidas.length === 1 ? '1 fuente marcada' : `${elegidas.length} fuentes marcadas`}</strong>
        <select aria-label="Mover a" value={destino} onChange={(e) => setDestino(e.target.value)}>
          <option value="">¿A dónde?</option>
          {dentro && <option value={SIN_CARPETA}>Sin carpeta (al curso)</option>}
          {destinos.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
        <div className="fila-botones">
          <button type="button" className="boton-secundario" onClick={alTerminar}>Cancelar</button>
          <button
            type="button"
            className="boton-secundario"
            disabled={elegidas.length === 0 || destino === ''}
            onClick={async () => {
              try {
                await moverFuentes(elegidas, destino === SIN_CARPETA ? null : destino)
                alTerminar()
              } catch (e) {
                setError(e instanceof Error ? e.message : 'No se pudo mover.')
              }
            }}
          >
            Mover
          </button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <Rejilla>
        {fuentes.map((f) => (
          <RectangulitoMarcable
            key={f.id}
            titulo={f.nombre}
            detalle={detalleDe(f)}
            marcado={marcadas.includes(f.id)}
            alMarcar={(si) => setMarcadas(si ? [...marcadas, f.id] : marcadas.filter((x) => x !== f.id))}
          />
        ))}
      </Rejilla>
    </>
  )
}

const cuantosArchivos = (n: number) => (n === 0 ? 'Vacía' : n === 1 ? '1 archivo' : `${n} archivos`)

const detalleDe = (f: Fuente) => (f.tipo === 'imagen' ? 'Foto' : f.paginas === 1 ? '1 página' : `${f.paginas} páginas`)

// Solo si hay algo que atender; una fuente lista muestra sus páginas.
function alertaDe(f: Fuente): string | undefined {
  if (f.estado === 'lista') return undefined
  if (f.estado === 'procesando' && !seEstaLeyendo(f.id)) return 'Se interrumpió: entra para volver a leerla'
  if (f.estado === 'sin-archivo') return 'Falta el archivo'
  if (f.estado === 'sin-texto') return 'Escaneado, sin texto'
  return NOMBRES_ESTADO_FUENTE[f.estado]
}

function esSinEspacio(e: unknown): boolean {
  const nombre = e instanceof Error ? e.name : ''
  return nombre === 'QuotaExceededError' || (e as { inner?: { name?: string } })?.inner?.name === 'QuotaExceededError'
}
