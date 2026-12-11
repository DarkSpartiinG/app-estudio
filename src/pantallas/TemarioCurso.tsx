import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { borrarTemasVacios, crearTema, temasDelCurso, temasVacios, type TemaVacio } from '../datos/temario.ts'
import type { Curso, Tarjeta } from '../datos/tipos.ts'
import { avance } from '../motor/avance.ts'
import { Circulo, EtiquetaEstado } from '../piezas/Estado.tsx'
import { Icono } from '../piezas/Icono.tsx'
import { MasInfo, SeccionPlegable } from '../piezas/Piezas.tsx'
import { useRecordado } from '../piezas/useRecordado.ts'
import OrganizarTemas from './OrganizarTemas.tsx'
import { useAhora, useMedidor } from './useMedidor.ts'

// Temas del curso: lo que se estudia (las fuentes y sus páginas van aparte). Lista corta y plegable;
// "Organizar" muestra todos, para ordenarlos, renombrarlos o eliminarlos (ver OrganizarTemas.tsx).
// La "ruta de nodos" con diseño propio se arma más adelante, cuando revisemos el diseño.

const TEMAS_A_LA_VISTA = 8

export default function TemarioCurso({ curso }: { curso: Curso }) {
  const recuerdoDe = useMedidor()
  const ahora = useAhora()
  const temas = useLiveQuery(() => temasDelCurso(curso.id), [curso.id])
  const tarjetas = useLiveQuery(() => db.tarjetas.where('cursoId').equals(curso.id).toArray(), [curso.id])
  const [abierta, setAbierta] = useRecordado(`temas-abiertos:${curso.id}`, true)
  const [todos, setTodos] = useRecordado(`temas-todos:${curso.id}`, false)
  const [organizando, setOrganizando] = useState(false)
  const [nombre, setNombre] = useState('')
  const [error, setError] = useState('')

  async function agregar(ev: FormEvent) {
    ev.preventDefault()
    try {
      await crearTema(curso.id, nombre)
      setNombre('')
      setError('')
      setTodos(true) // el nuevo va al final: que se vea
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear el tema.')
    }
  }

  if (!temas || !tarjetas) return null
  const porTema = new Map<string, Tarjeta[]>()
  for (const t of tarjetas) porTema.set(t.temaId, [...(porTema.get(t.temaId) ?? []), t])
  const recortar = !todos && temas.length > TEMAS_A_LA_VISTA
  const visibles = recortar ? temas.slice(0, TEMAS_A_LA_VISTA) : temas

  return (
    <SeccionPlegable
      titulo={<>Temas<span className="cuenta">{temas.length}</span></>}
      abierta={abierta}
      alAlternar={() => setAbierta(!abierta)}
      accion={temas.length > 0 && <button type="button" className="boton-discreto" onClick={() => setOrganizando(!organizando)}>{organizando ? 'Listo' : 'Organizar'}</button>}
    >
      {temas.length === 0 && (
        <div className="tarjeta vacia">Todavía no hay temas. Escribe el primero abajo (por ejemplo, “Límites”) o créalos con el índice por IA, dentro de una fuente.</div>
      )}
      {organizando && temas.length > 0 && (
        <>
          <BorrarVacios curso={curso} />
          <OrganizarTemas temas={temas} preguntas={new Map([...porTema].map(([id, l]) => [id, l.length]))} />
        </>
      )}
      {!organizando && visibles.length > 0 && (
        <ol className="tarjeta lista-temas">
          {visibles.map((tema, i) => {
            const suyas = porTema.get(tema.id) ?? []
            const a = recuerdoDe ? avance(suyas, curso, ahora, recuerdoDe) : undefined
            return (
              <li key={tema.id}>
                <Link to={`/cursos/${curso.id}/temas/${tema.id}`} className="fila-tema">
                  <Circulo valor={a?.porcentaje ?? null} nombre="Recuerdas hoy" />
                  <span className="fila-tema-texto">
                    <span className="fila-tema-nombre">
                      {i + 1}. {tema.nombre}
                      {tema.sugeridoPorIA && <span className="etiqueta-ia">Sugerido por IA · no está en tus fuentes</span>}
                    </span>
                    <span className="fila-tema-datos tenue">
                      {a && <EtiquetaEstado estado={a.estado} />}
                      {suyas.length > 0 && (suyas.length === 1 ? '1 pregunta' : `${suyas.length} preguntas`)}
                    </span>
                  </span>
                  <Icono nombre="derecha" />
                </Link>
              </li>
            )
          })}
        </ol>
      )}
      {!organizando && temas.length > TEMAS_A_LA_VISTA && (
        <button type="button" className="boton-enlace" onClick={() => setTodos(!todos)}>{recortar ? `Ver los ${temas.length} temas` : 'Ver menos'}</button>
      )}
      <form className="fila-agregar" onSubmit={agregar}>
        <input aria-label="Nombre del tema nuevo" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre del tema nuevo" />
        <button type="submit" className="boton-secundario boton-corto">Agregar</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
    </SeccionPlegable>
  )
}

// Borra varios temas sin preguntas a la vez. Vienen marcados solo los que se llaman como una página
// suelta ("Diapositiva 12"): los demás también están vacíos, pero pueden ser temas buenos recién creados.
function BorrarVacios({ curso }: { curso: Curso }) {
  const vacios = useLiveQuery(() => temasVacios(curso.id), [curso.id])
  const [abierto, setAbierto] = useState(false)
  const [aviso, setAviso] = useState('')
  if (!vacios) return null
  if (abierto && vacios.length > 0) {
    return (
      <ElegirVacios
        curso={curso}
        vacios={vacios}
        alCerrar={(borrados) => {
          setAbierto(false)
          if (borrados !== undefined) setAviso(`Listo: ${borrados === 1 ? 'se borró 1 tema vacío' : `se borraron ${borrados} temas vacíos`}.`)
        }}
      />
    )
  }
  return (
    <>
      {aviso && <p className="exito" role="status">{aviso}</p>}
      {vacios.length > 0 ? (
        <button type="button" className="boton-peligro-suave" onClick={() => { setAviso(''); setAbierto(true) }}><Icono nombre="papelera" />Borrar temas vacíos… ({vacios.length})</button>
      ) : (
        !aviso && <p className="tenue sin-margen">No hay temas vacíos: todos tienen preguntas.</p>
      )}
    </>
  )
}

function ElegirVacios({ curso, vacios, alCerrar }: { curso: Curso; vacios: TemaVacio[]; alCerrar: (borrados?: number) => void }) {
  const [elegidos, setElegidos] = useState<Set<string>>(() => new Set(vacios.filter((v) => v.sugerido).map((v) => v.tema.id)))
  const [confirmando, setConfirmando] = useState(false)
  const [error, setError] = useState('')
  const marcados = vacios.filter((v) => elegidos.has(v.tema.id))
  const cuantos = marcados.length === 1 ? '1 tema' : `${marcados.length} temas`
  const alternar = (id: string) =>
    setElegidos((s) => {
      const nuevo = new Set(s)
      if (!nuevo.delete(id)) nuevo.add(id)
      return nuevo
    })

  return (
    <div className="tarjeta peligro">
      <strong>Temas sin ninguna pregunta</strong>
      <p className="tenue sin-margen">Revisa cuáles quieres borrar.</p>
      <MasInfo>
        Vienen marcados solo los que se llaman como una página suelta. Los otros también están vacíos, pero pueden ser temas que acabas de crear. Los temas con
        preguntas, aunque estén “por revisar”, no aparecen aquí.
      </MasInfo>
      <div className="fila-botones">
        <button type="button" className="boton-secundario" disabled={confirmando} onClick={() => setElegidos(new Set(vacios.map((v) => v.tema.id)))}>Marcar todos</button>
        <button type="button" className="boton-secundario" disabled={confirmando} onClick={() => setElegidos(new Set())}>Desmarcar todos</button>
      </div>
      <div className="lista-con-tope">
        {vacios.map(({ tema, conPaginas }) => (
          <label key={tema.id} className="fila-check">
            <input type="checkbox" checked={elegidos.has(tema.id)} disabled={confirmando} onChange={() => alternar(tema.id)} />
            <span>
              {tema.nombre} {conPaginas && <span className="tenue">(tiene páginas de una fuente)</span>}
            </span>
          </label>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {confirmando ? (
        <>
          <p className="sin-margen">¿Borrar {cuantos} para siempre? Tus fuentes y tus preguntas no se tocan.</p>
          <div className="fila-botones">
            <button type="button" className="boton-secundario" onClick={() => setConfirmando(false)}>No</button>
            <button
              type="button"
              className="boton-peligro"
              onClick={async () => {
                try {
                  alCerrar(await borrarTemasVacios(curso.id, marcados.map((v) => v.tema.id)))
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'No se pudieron borrar los temas.')
                  setConfirmando(false)
                }
              }}
            >
              <Icono nombre="papelera" />
              Sí, borrar {cuantos}
            </button>
          </div>
        </>
      ) : (
        <div className="fila-botones">
          <button type="button" className="boton-secundario" onClick={() => alCerrar()}>Cancelar</button>
          <button type="button" className="boton-peligro" disabled={marcados.length === 0} onClick={() => setConfirmando(true)}><Icono nombre="papelera" />Borrar {cuantos}…</button>
        </div>
      )}
    </div>
  )
}
