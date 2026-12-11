import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Icono, type NombreIcono } from './Icono.tsx'

// Piezas de pantalla que se repiten. Aquí va solo la estructura: los colores, la letra y los espacios
// salen de estilo/tokens.css, para poder rediseñar la app sin rehacer las pantallas.

// Rectangulito: una fuente, "Páginas escaneadas", "Capítulos" o una carpeta.
export function Rectangulito({ a, icono, titulo, detalle, alerta }: { a: string; icono: NombreIcono; titulo: string; detalle: string; alerta?: string }) {
  return (
    <Link to={a} className="rectangulito" title={titulo}>
      <span className="recuadro"><Icono nombre={icono} /></span>
      <span className="rectangulito-texto">
        <strong>{titulo}</strong>
        <span className={alerta ? 'urgente' : 'tenue'}>{alerta ?? detalle}</span>
      </span>
    </Link>
  )
}

// El mismo rectangulito, pero para marcarlo en vez de abrirlo.
export function RectangulitoMarcable({ titulo, detalle, marcado, alMarcar }: { titulo: string; detalle: string; marcado: boolean; alMarcar: (marcado: boolean) => void }) {
  return (
    <label className={marcado ? 'rectangulito marcado' : 'rectangulito'} title={titulo}>
      <input type="checkbox" checked={marcado} onChange={(e) => alMarcar(e.target.checked)} />
      <span className="rectangulito-texto">
        <strong>{titulo}</strong>
        <span className="tenue">{detalle}</span>
      </span>
    </label>
  )
}

// Rejilla de rectangulitos: 2 por fila en el celular, más en pantallas anchas.
export const Rejilla = ({ children }: { children: ReactNode }) => <div className="rejilla-rectangulitos">{children}</div>

// Botón redondo para volver, arriba de la pantalla.
export const Volver = ({ a, texto }: { a: string; texto: string }) => (
  <Link to={a} className="boton-icono volver" aria-label={texto} title={texto}><Icono nombre="izquierda" /></Link>
)

// Explicación larga, plegada. Los costos y los avisos de gasto nunca van aquí: se ven siempre.
export const MasInfo = ({ children }: { children: ReactNode }) => (
  <details className="mas-info">
    <summary><Icono nombre="derecha" clase="flecha" /> Más información</summary>
    <p>{children}</p>
  </details>
)

// Título de una sección que se abre y se cierra al tocarlo, con una acción opcional a la derecha.
export function SeccionPlegable(props: { titulo: ReactNode; abierta: boolean; alAlternar: () => void; accion?: ReactNode; children: ReactNode }) {
  return (
    <section className="pila">
      <div className="titulo-seccion">
        <h2>
          <button type="button" className="boton-plegar" aria-expanded={props.abierta} onClick={props.alAlternar}>
            <Icono nombre="derecha" clase="flecha" /> {props.titulo}
          </button>
        </h2>
        {props.abierta && props.accion}
      </div>
      {props.abierta && props.children}
    </section>
  )
}

// Una línea para escribir un nombre, con Cancelar y Guardar. Si no se puede guardar, dice por qué.
export function FilaNombre(props: { etiqueta: string; inicial?: string; boton?: string; alGuardar: (nombre: string) => Promise<unknown>; alCerrar: () => void }) {
  const [nombre, setNombre] = useState(props.inicial ?? '')
  const [error, setError] = useState('')
  return (
    <form
      className="fila-agregar"
      onSubmit={async (ev) => {
        ev.preventDefault()
        try {
          await props.alGuardar(nombre)
          props.alCerrar()
        } catch (e) {
          setError(e instanceof Error ? e.message : 'No se pudo guardar.')
        }
      }}
    >
      <input aria-label={props.etiqueta} placeholder={props.etiqueta} value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus />
      <button type="button" className="boton-secundario boton-corto" onClick={props.alCerrar}>Cancelar</button>
      <button type="submit" className="boton-secundario boton-corto">{props.boton ?? 'Guardar'}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  )
}

// El título de la pantalla, con su botón para cambiarlo. "de": qué se renombra (fuente, carpeta).
export function TituloEditable({ nombre, de, alGuardar }: { nombre: string; de: string; alGuardar: (nombre: string) => Promise<unknown> }) {
  const [editando, setEditando] = useState(false)
  if (editando) return <FilaNombre etiqueta={`Nombre de la ${de}`} inicial={nombre} alGuardar={alGuardar} alCerrar={() => setEditando(false)} />
  return (
    <div className="titulo-con-accion">
      <h1 className="titulo-largo">{nombre}</h1>
      <button type="button" className="boton-icono" aria-label={`Renombrar ${de}`} onClick={() => setEditando(true)}><Icono nombre="lapiz" /></button>
    </div>
  )
}
