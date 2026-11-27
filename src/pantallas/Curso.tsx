import { Link } from 'react-router'
import Pantalla from './Pantalla.tsx'

export default function Curso() {
  return (
    <Pantalla titulo="Curso" descripcion="Ruta de nodos por tema, fuentes y temario editable.">
      <Link to="/cursos" className="enlace-volver">← Volver a Cursos</Link>
    </Pantalla>
  )
}
