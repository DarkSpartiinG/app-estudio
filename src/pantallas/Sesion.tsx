import { Link } from 'react-router'
import Pantalla from './Pantalla.tsx'

export default function Sesion() {
  return (
    <Pantalla titulo="Sesión" descripcion="Bloque actual, temporizador, pregunta o ejercicio y tu respuesta.">
      <Link to="/hoy" className="enlace-volver">← Volver a Hoy</Link>
    </Pantalla>
  )
}
