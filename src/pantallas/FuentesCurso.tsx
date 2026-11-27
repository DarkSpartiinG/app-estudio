import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { seEstaLeyendo, subirImagen, subirPdf } from '../datos/fuentes.ts'
import { NOMBRES_ESTADO_FUENTE, type Curso } from '../datos/tipos.ts'
import { leerPdfEnNavegador, reducirImagen, tamanoLegible } from '../fuentes/navegador.ts'

// Fuentes del curso (hito 4b): subir PDF y fotos, y ver su estado.


type Progreso = { nombre: string; hechas: number; total: number }

export default function FuentesCurso({ curso }: { curso: Curso }) {
  const fuentes = useLiveQuery(
    async () => (await db.fuentes.where('cursoId').equals(curso.id).toArray()).sort((a, b) => a.creado.localeCompare(b.creado)),
    [curso.id],
  )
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
      {fuentes.length === 0 && !ocupado && (
        <div className="tarjeta vacia">Sube los PDF y fotos de este curso. Se guardan solo en este dispositivo.</div>
      )}
      {fuentes.map((f) => (
        <Link key={f.id} to={`/cursos/${curso.id}/fuentes/${f.id}`} className="tarjeta enlace fila-fuente">
          <span className="fila-fuente-icono" aria-hidden="true">{f.tipo === 'pdf' ? '📄' : '🖼'}</span>
          <span className="fila-fuente-texto">
            <strong>{f.nombre}</strong>
            <span className="tenue">
              {f.tipo === 'pdf' && f.paginas > 0 && `${f.paginas} páginas · `}
              {tamanoLegible(f.bytes)} ·{' '}
              <span className={f.estado === 'lista' ? undefined : 'urgente'}>
                {f.estado === 'procesando' && !seEstaLeyendo(f.id) ? 'Se interrumpió: entra para volver a leerlo' : NOMBRES_ESTADO_FUENTE[f.estado]}
              </span>
            </span>
          </span>
        </Link>
      ))}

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

      <button type="button" className="boton-secundario" disabled={ocupado} onClick={() => entrada.current?.click()}>
        + Subir PDF o fotos
      </button>
      <input ref={entrada} type="file" accept="application/pdf,.pdf,image/*" multiple hidden onChange={elegir} />
      {aviso && <p className={aviso.tipo === 'ok' ? 'exito' : 'error'} role="status">{aviso.texto}</p>}
      {espacio && (
        <small className="tenue">
          Espacio usado por la app: {tamanoLegible(espacio.usado)} · disponible: {tamanoLegible(espacio.libre)}
        </small>
      )}
    </div>
  )
}

function esSinEspacio(e: unknown): boolean {
  const nombre = e instanceof Error ? e.name : ''
  return nombre === 'QuotaExceededError' || (e as { inner?: { name?: string } })?.inner?.name === 'QuotaExceededError'
}
