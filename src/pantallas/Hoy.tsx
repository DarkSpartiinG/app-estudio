import { Link } from 'react-router'
import Pantalla from './Pantalla.tsx'

export default function Hoy() {
  return (
    <Pantalla titulo="Hoy" descripcion="Los dos cursos del día, repasos vencidos, primer paso pequeño y racha.">
      <Link to="/sesion" className="boton-principal">Empezar sesión</Link>
    </Pantalla>
  )
}
