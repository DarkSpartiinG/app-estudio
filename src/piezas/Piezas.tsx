import type { ReactNode } from 'react'
import { Link } from 'react-router'

// Piezas de pantalla que se repiten. Aquí va solo la estructura: los colores, la letra y los espacios
// salen de index.css, para poder rediseñar la app sin rehacer las pantallas.

// Rectangulito: una fuente, "Páginas escaneadas", "Capítulos" (y, en la etapa 2, las carpetas).
export function Rectangulito({ a, icono, titulo, detalle, alerta }: { a: string; icono: string; titulo: string; detalle: string; alerta?: string }) {
  return (
    <Link to={a} className="rectangulito" title={titulo}>
      <span className="rectangulito-icono" aria-hidden="true">{icono}</span>
      <span className="rectangulito-texto">
        <strong>{titulo}</strong>
        <span className={alerta ? 'urgente' : 'tenue'}>{alerta ?? detalle}</span>
      </span>
    </Link>
  )
}

// Rejilla de rectangulitos: 2 por fila en el celular, más en pantallas anchas.
export const Rejilla = ({ children }: { children: ReactNode }) => <div className="rejilla-rectangulitos">{children}</div>

// Título de una sección que se abre y se cierra al tocarlo, con una acción opcional a la derecha.
export function SeccionPlegable(props: { titulo: string; abierta: boolean; alAlternar: () => void; accion?: ReactNode; children: ReactNode }) {
  return (
    <section className="pila">
      <div className="titulo-seccion">
        <h2>
          <button type="button" className="boton-plegar" aria-expanded={props.abierta} onClick={props.alAlternar}>
            <span className="flecha" aria-hidden="true">▸</span> {props.titulo}
          </button>
        </h2>
        {props.abierta && props.accion}
      </div>
      {props.abierta && props.children}
    </section>
  )
}
