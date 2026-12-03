import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { crearTema, moverTema, temasDelCurso } from '../datos/temario.ts'
import type { Curso, Tarjeta } from '../datos/tipos.ts'
import { avance, NOMBRES_ESTADO } from '../motor/avance.ts'
import { useAhora, useMedidor } from './useMedidor.ts'

// Lista de temas del curso, con su estado, para elegir qué estudiar (hito 4a).
// La "ruta de nodos" con diseño propio se arma más adelante, cuando revisemos el diseño.
export default function TemarioCurso({ curso }: { curso: Curso }) {
  const recuerdoDe = useMedidor()
  const ahora = useAhora()
  const temas = useLiveQuery(() => temasDelCurso(curso.id), [curso.id])
  const tarjetas = useLiveQuery(() => db.tarjetas.where('cursoId').equals(curso.id).toArray(), [curso.id])
  const [nombre, setNombre] = useState('')
  const [error, setError] = useState('')

  async function agregar(ev: FormEvent) {
    ev.preventDefault()
    try {
      await crearTema(curso.id, nombre)
      setNombre('')
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear el tema.')
    }
  }

  if (!temas || !tarjetas) return null
  const porTema = new Map<string, Tarjeta[]>()
  for (const t of tarjetas) porTema.set(t.temaId, [...(porTema.get(t.temaId) ?? []), t])

  return (
    <div className="pila">
      {temas.length === 0 && (
        <div className="tarjeta vacia">Todavía no hay temas. Escribe el primero abajo (por ejemplo, “Límites”).</div>
      )}
      {temas.map((tema, i) => {
        const suyas = porTema.get(tema.id) ?? []
        const a = recuerdoDe ? avance(suyas, curso, ahora, recuerdoDe) : undefined
        return (
          <div key={tema.id} className="tarjeta fila-tema">
            <Link to={`/cursos/${curso.id}/temas/${tema.id}`} className="fila-tema-enlace">
              <strong>{i + 1}. {tema.nombre}</strong>
              {tema.sugeridoPorIA && <span className="etiqueta-ia">💡 Sugerido por IA · no está en tus fuentes</span>}
              <span className="tenue">
                {suyas.length} {suyas.length === 1 ? 'pregunta' : 'preguntas'}
                {a && (
                  <>
                    {' · '}
                    <span className={`estado estado-${a.estado}`}>{NOMBRES_ESTADO[a.estado]}</span>
                    {a.porcentaje !== null && ` · ${a.porcentaje}%`}
                  </>
                )}
              </span>
            </Link>
            <div className="fila-tema-mover">
              <button type="button" className="boton-icono" aria-label={`Subir ${tema.nombre}`} disabled={i === 0} onClick={() => moverTema(tema.id, -1)}>↑</button>
              <button type="button" className="boton-icono" aria-label={`Bajar ${tema.nombre}`} disabled={i === temas.length - 1} onClick={() => moverTema(tema.id, 1)}>↓</button>
            </div>
          </div>
        )
      })}
      <form className="fila-agregar" onSubmit={agregar}>
        <input aria-label="Nombre del tema nuevo" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre del tema nuevo" />
        <button type="submit" className="boton-secundario boton-corto">Agregar</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  )
}
