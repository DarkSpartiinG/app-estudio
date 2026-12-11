import { NavLink, Navigate, Route, Routes } from 'react-router'
import Hoy from './pantallas/Hoy.tsx'
import Cursos from './pantallas/Cursos.tsx'
import Curso from './pantallas/Curso.tsx'
import FormularioCurso from './pantallas/FormularioCurso.tsx'
import Tema from './pantallas/Tema.tsx'
import CarpetaFuentes from './pantallas/CarpetaFuentes.tsx'
import FuenteDetalle from './pantallas/FuenteDetalle.tsx'
import Diapositivas from './pantallas/Diapositivas.tsx'
import Capitulos from './pantallas/Capitulos.tsx'
import Sesion from './pantallas/Sesion.tsx'
import Tutor from './pantallas/Tutor.tsx'
import Agenda from './pantallas/Agenda.tsx'
import Ajustes from './pantallas/Ajustes.tsx'
import AvisoActualizacion from './AvisoActualizacion.tsx'
import AvisosDeshacer from './piezas/AvisosDeshacer.tsx'

// Menú principal. Curso se abre desde Cursos y Sesión desde Hoy.
const menu = [
  { ruta: '/hoy', nombre: 'Hoy', icono: '☀' },
  { ruta: '/cursos', nombre: 'Cursos', icono: '▤' },
  { ruta: '/tutor', nombre: 'Tutor', icono: '✦' },
  { ruta: '/agenda', nombre: 'Agenda', icono: '▦' },
  { ruta: '/ajustes', nombre: 'Ajustes', icono: '⚙' },
]

export default function App() {
  return (
    <div className="marco">
      <nav className="menu" aria-label="Menú principal">
        <span className="marca">Estudio</span>
        {menu.map((m) => (
          <NavLink key={m.ruta} to={m.ruta} className="menu-item">
            <span className="menu-icono" aria-hidden="true">{m.icono}</span>
            <span>{m.nombre}</span>
          </NavLink>
        ))}
      </nav>
      <main className="contenido">
        <Routes>
          <Route path="/" element={<Navigate to="/hoy" replace />} />
          <Route path="/hoy" element={<Hoy />} />
          <Route path="/cursos" element={<Cursos />} />
          <Route path="/cursos/nuevo" element={<FormularioCurso />} />
          <Route path="/cursos/:id" element={<Curso />} />
          <Route path="/cursos/:id/editar" element={<FormularioCurso />} />
          <Route path="/cursos/:id/temas/:temaId" element={<Tema />} />
          <Route path="/cursos/:id/carpetas/:carpetaId" element={<CarpetaFuentes />} />
          <Route path="/cursos/:id/fuentes/:fuenteId" element={<FuenteDetalle />} />
          <Route path="/cursos/:id/fuentes/:fuenteId/paginas" element={<Diapositivas />} />
          <Route path="/cursos/:id/fuentes/:fuenteId/capitulos" element={<Capitulos />} />
          <Route path="/sesion" element={<Sesion />} />
          <Route path="/tutor" element={<Tutor />} />
          <Route path="/agenda" element={<Agenda />} />
          <Route path="/ajustes" element={<Ajustes />} />
          <Route path="*" element={<Navigate to="/hoy" replace />} />
        </Routes>
      </main>
      <AvisoActualizacion />
      <AvisosDeshacer />
    </div>
  )
}
