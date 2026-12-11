import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { crearTemasDesdePartes, partesDeFuente } from '../datos/fuentes.ts'
import { temasDelCurso } from '../datos/temario.ts'
import type { Fuente, Parte, Tema } from '../datos/tipos.ts'
import { Icono } from '../piezas/Icono.tsx'
import SelectorTema from './SelectorTema.tsx'

// Capítulos de un libro grande (no entra en el índice por IA): aquí se elige a qué tema va cada uno.
// La IA usa solo los capítulos del tema que se le pida.

const METODOS: Record<string, string> = {
  indice: 'según el índice del PDF',
  titulos: 'según los títulos detectados (el PDF no trae índice)',
  bloques: 'en bloques de 10 páginas (no se encontraron capítulos)',
}

export default function Capitulos() {
  const { id, fuenteId } = useParams()
  const datos = useLiveQuery(async () => {
    const fuente = await db.fuentes.get(fuenteId ?? '')
    if (!fuente || fuente.cursoId !== id) return null
    const [partes, temas] = await Promise.all([partesDeFuente(fuente.id), temasDelCurso(fuente.cursoId)])
    return { fuente, partes, temas }
  }, [id, fuenteId])

  if (datos === undefined) return null
  if (datos === null) {
    return (
      <section className="pantalla">
        <Link to={`/cursos/${id}`} className="enlace-volver">← Volver al curso</Link>
        <div className="tarjeta vacia">Esta fuente no existe o fue borrada.</div>
      </section>
    )
  }
  const { fuente, partes, temas } = datos
  const capitulos = partes.filter((p) => p.padreId === null)
  return (
    <section className="pantalla">
      <Link to={`/cursos/${fuente.cursoId}/fuentes/${fuente.id}`} className="enlace-volver">← {fuente.nombre}</Link>
      <h1>Capítulos</h1>
      <p className="tenue sin-margen">
        {capitulos.length} partes {METODOS[fuente.metodo ?? ''] ?? ''}. Toca una para elegir su tema: la IA usará solo las partes del tema que le pidas.
      </p>
      {capitulos.length > 0 && <CrearTemas partes={capitulos} />}
      {capitulos.map((c) => (
        <Capitulo key={c.id} fuente={fuente} capitulo={c} secciones={partes.filter((s) => s.padreId === c.id)} temas={temas} />
      ))}
    </section>
  )
}

const paginasDe = (p: Parte) => (p.desde === p.hasta ? `p. ${p.desde}` : `pp. ${p.desde}–${p.hasta}`)

function Capitulo({ fuente, capitulo: c, secciones, temas }: { fuente: Fuente; capitulo: Parte; secciones: Parte[]; temas: Tema[] }) {
  const [abierto, setAbierto] = useState(false)
  const tema = temas.find((t) => c.temaIds.includes(t.id))
  return (
    <div className="tarjeta plegado">
      <button type="button" className="plegado-cabecera" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        <Icono nombre="derecha" clase="flecha" />
        <span className="plegado-texto">
          <strong>{c.titulo}</strong>
          <span className="tenue">{paginasDe(c)} · {tema ? `Tema: ${tema.nombre}` : 'Sin tema'}</span>
        </span>
      </button>
      {abierto && (
        <div className="plegado-contenido">
          {temas.length > 0 ? <SelectorTema parte={c} temas={temas} /> : <p className="tenue sin-margen">Todavía no hay temas en este curso.</p>}
          {secciones.length > 0 && temas.length > 0 && (
            <>
              <p className="tenue sin-margen">Si el capítulo tiene un tema, sus secciones van con él. Asigna una sección aparte solo si quieres separarla.</p>
              {secciones.map((s) => (
                <div key={s.id} className="seccion">
                  <div className="fila-parte">
                    <span>{s.titulo}</span>
                    <span className="tenue">{paginasDe(s)}</span>
                  </div>
                  <SelectorTema parte={s} temas={temas} />
                </div>
              ))}
            </>
          )}
          <Link to={`/cursos/${fuente.cursoId}/fuentes/${fuente.id}/paginas?ver=${c.desde}-${c.hasta}`} className="enlace-volver">Ver sus páginas</Link>
        </div>
      )}
    </div>
  )
}

function CrearTemas({ partes }: { partes: Parte[] }) {
  const navigate = useNavigate()
  const [abierto, setAbierto] = useState(false)
  const [elegidas, setElegidas] = useState<string[]>(() => partes.filter((p) => p.sugerirTema && p.temaIds.length === 0).map((p) => p.id))
  const [error, setError] = useState('')
  if (!abierto) return <button type="button" className="boton-secundario" onClick={() => setAbierto(true)}>Crear temas desde los capítulos…</button>
  const alternar = (id: string) => setElegidas((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))
  return (
    <div className="tarjeta pila">
      <p className="sin-margen">Se crea un tema por cada parte marcada, con su mismo nombre. Ya vienen marcados los que parecen capítulos.</p>
      <div className="fila-botones">
        <button type="button" className="boton-secundario" onClick={() => setElegidas(partes.map((p) => p.id))}>Marcar todo</button>
        <button type="button" className="boton-secundario" onClick={() => setElegidas([])}>Desmarcar todo</button>
      </div>
      {partes.map((p) => (
        <label key={p.id} className="fila-check">
          <input type="checkbox" checked={elegidas.includes(p.id)} onChange={() => alternar(p.id)} />
          <span>
            {p.titulo} <span className="tenue">{p.temaIds.length > 0 ? '(ya tiene tema)' : ''}</span>
          </span>
        </label>
      ))}
      {error && <p className="error">{error}</p>}
      <div className="fila-botones">
        <button type="button" className="boton-secundario" onClick={() => setAbierto(false)}>Cancelar</button>
        <button
          type="button"
          className="boton-secundario"
          disabled={elegidas.length === 0}
          onClick={async () => {
            try {
              await crearTemasDesdePartes(elegidas)
              navigate(`/cursos/${partes[0].cursoId}`)
            } catch (e) {
              setError(e instanceof Error ? e.message : 'No se pudieron crear los temas.')
            }
          }}
        >
          Crear {elegidas.length} {elegidas.length === 1 ? 'tema' : 'temas'}
        </button>
      </div>
    </div>
  )
}
