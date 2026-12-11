import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { guardarOrdenFuentes, leerOrdenFuentes, ordenarFuentes, ORDENES_FUENTES, seEstaLeyendo, subirImagen, subirPdf, type OrdenFuentes } from '../datos/fuentes.ts'
import { NOMBRES_ESTADO_FUENTE, type Curso, type Fuente } from '../datos/tipos.ts'
import { leerPdfEnNavegador, reducirImagen, tamanoLegible } from '../fuentes/navegador.ts'
import { Rectangulito, Rejilla } from '../piezas/Piezas.tsx'
import { useRecordado } from '../piezas/useRecordado.ts'

// Fuentes del curso, como en un administrador de archivos: el botón de subir siempre arriba y cada
// fuente como un rectangulito. Al tocarla se abre con sus datos y sus páginas.

const FUENTES_A_LA_VISTA = 6

type Progreso = { nombre: string; hechas: number; total: number }

export default function FuentesCurso({ curso }: { curso: Curso }) {
  const orden = useLiveQuery(leerOrdenFuentes)
  const sinOrdenar = useLiveQuery(() => db.fuentes.where('cursoId').equals(curso.id).toArray(), [curso.id])
  const fuentes = sinOrdenar && orden ? ordenarFuentes(sinOrdenar, orden) : undefined
  const [todas, setTodas] = useRecordado(`fuentes-todas:${curso.id}`, false)
  const [progreso, setProgreso] = useState<Progreso>()
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string }>()
  const [espacio, setEspacio] = useState<{ usado: number; libre: number }>()
  const entrada = useRef<HTMLInputElement>(null)
  const ocupado = progreso !== undefined

  useEffect(() => {
    navigator.storage?.estimate?.().then((e) => e.quota && setEspacio({ usado: e.usage ?? 0, libre: e.quota - (e.usage ?? 0) })).catch(() => {})
  }, [fuentes?.length])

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
          })
          const f = await db.fuentes.get(id)
          if (f?.estado === 'error') errores.push(`${a.name}: ${f.error}`)
          else listos++
        } else if (a.type.startsWith('image/')) {
          setProgreso({ nombre: a.name, hechas: 0, total: 1 })
          await subirImagen(curso.id, a, a.name, reducirImagen)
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

  if (!fuentes) return null

  return (
    <div className="pila">
      <div className="titulo-seccion">
        <h2>Fuentes{fuentes.length > 0 && ` (${fuentes.length})`}</h2>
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
      {fuentes.length > 1 && (
        <label className="ordenar">
          <span className="tenue">Ordenar:</span>
          <select value={orden} onChange={(e) => guardarOrdenFuentes(e.target.value as OrdenFuentes)}>
            {ORDENES_FUENTES.map((o) => <option key={o.valor} value={o.valor}>{o.nombre}</option>)}
          </select>
        </label>
      )}
      {fuentes.length === 0 && !ocupado && (
        <div className="tarjeta vacia">Sube los PDF y fotos de este curso. Se guardan solo en este dispositivo.</div>
      )}
      {fuentes.length > 0 && (
        <Rejilla>
          {(todas ? fuentes : fuentes.slice(0, FUENTES_A_LA_VISTA)).map((f) => (
            <Rectangulito
              key={f.id}
              a={`/cursos/${curso.id}/fuentes/${f.id}`}
              icono={f.tipo === 'pdf' ? '📄' : '🖼'}
              titulo={f.nombre}
              detalle={f.tipo === 'pdf' ? (f.paginas === 1 ? '1 página' : `${f.paginas} páginas`) : 'Foto'}
              alerta={alertaDe(f)}
            />
          ))}
        </Rejilla>
      )}
      {fuentes.length > FUENTES_A_LA_VISTA && (
        <button type="button" className="boton-enlace" onClick={() => setTodas(!todas)}>{todas ? 'Ver menos' : `Ver las ${fuentes.length} fuentes`}</button>
      )}
      {espacio && (
        <small className="tenue">
          Espacio usado por la app: {tamanoLegible(espacio.usado)} · disponible: {tamanoLegible(espacio.libre)}
        </small>
      )}
    </div>
  )
}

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
