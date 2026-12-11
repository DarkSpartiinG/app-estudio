import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { borrarCarpeta, renombrarCarpeta } from '../datos/carpetas.ts'
import { db } from '../datos/db.ts'
import type { Carpeta } from '../datos/tipos.ts'
import { Icono } from '../piezas/Icono.tsx'
import { TituloEditable } from '../piezas/Piezas.tsx'
import FuentesCurso from './FuentesCurso.tsx'

// Una carpeta por dentro: la misma lista de fuentes del curso, pero solo con las suyas.

export default function CarpetaFuentes() {
  const { id, carpetaId } = useParams()
  const datos = useLiveQuery(async () => {
    const [carpeta, curso] = await Promise.all([db.carpetas.get(carpetaId ?? ''), db.cursos.get(id ?? '')])
    return carpeta && curso && carpeta.cursoId === curso.id ? { carpeta, curso } : null
  }, [id, carpetaId])

  if (datos === undefined) return null
  if (datos === null) {
    return (
      <section className="pantalla">
        <Link to={`/cursos/${id}`} className="enlace-volver">← Volver al curso</Link>
        <div className="tarjeta vacia">Esta carpeta no existe o fue borrada. Sus fuentes están en el curso.</div>
      </section>
    )
  }
  const { carpeta, curso } = datos
  return (
    <section className="pantalla" key={carpeta.id}>
      <Link to={`/cursos/${curso.id}`} className="enlace-volver">← {curso.nombre}</Link>
      <TituloEditable nombre={carpeta.nombre} de="carpeta" alGuardar={(nombre) => renombrarCarpeta(carpeta.id, nombre)} />
      <FuentesCurso curso={curso} carpeta={carpeta} />
      <Borrar carpeta={carpeta} />
    </section>
  )
}

function Borrar({ carpeta }: { carpeta: Carpeta }) {
  const navigate = useNavigate()
  const [abierto, setAbierto] = useState(false)
  if (!abierto) return <button type="button" className="boton-peligro-suave" onClick={() => setAbierto(true)}><Icono nombre="papelera" />Borrar esta carpeta…</button>
  return (
    <div className="tarjeta peligro">
      <p className="sin-margen">
        Se borra solo la carpeta “{carpeta.nombre}”. Sus fuentes no se borran: vuelven al curso.
      </p>
      <div className="fila-botones">
        <button type="button" className="boton-secundario" onClick={() => setAbierto(false)}>Cancelar</button>
        <button
          type="button"
          className="boton-peligro"
          onClick={async () => {
            await borrarCarpeta(carpeta.id)
            navigate(`/cursos/${carpeta.cursoId}`, { replace: true })
          }}
        >
          <Icono nombre="papelera" />
          Borrar la carpeta
        </button>
      </div>
    </div>
  )
}
