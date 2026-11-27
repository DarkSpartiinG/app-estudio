import { Link } from 'react-router'
import Pantalla from './Pantalla.tsx'

export default function Cursos() {
  return (
    <Pantalla titulo="Cursos" descripcion="Cursos activos y en mantenimiento, con nivel de preparación y días al examen.">
      <Link to="/cursos/ejemplo" className="tarjeta enlace">Curso de ejemplo →</Link>
    </Pantalla>
  )
}
