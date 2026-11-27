import type { ReactNode } from 'react'

type Props = {
  titulo: string
  descripcion: string
  children?: ReactNode
}

// Estructura común de las pantallas mientras están vacías.
export default function Pantalla({ titulo, descripcion, children }: Props) {
  return (
    <section className="pantalla">
      <h1>{titulo}</h1>
      <p className="tenue">{descripcion}</p>
      <div className="tarjeta vacia">Esta pantalla todavía está vacía.</div>
      {children}
    </section>
  )
}
