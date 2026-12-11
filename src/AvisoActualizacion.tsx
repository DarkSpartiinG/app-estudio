import { Icono } from './piezas/Icono.tsx'
import { useRegisterSW } from 'virtual:pwa-register/react'

// Avisa cuando hay una versión nueva publicada. La app no se recarga sola,
// para no cortar una sesión de estudio: Miky decide cuándo actualizar.
export default function AvisoActualizacion() {
  const {
    offlineReady: [listaSinInternet, setListaSinInternet],
    needRefresh: [hayVersionNueva, setHayVersionNueva],
    updateServiceWorker,
  } = useRegisterSW()

  if (hayVersionNueva) {
    return (
      <div className="aviso" role="status">
        <span>Hay una versión nueva de la app.</span>
        <button className="aviso-boton" onClick={() => updateServiceWorker(true)}>Actualizar</button>
        <button className="aviso-cerrar" onClick={() => setHayVersionNueva(false)} aria-label="Cerrar"><Icono nombre="cerrar" /></button>
      </div>
    )
  }

  if (listaSinInternet) {
    return (
      <div className="aviso" role="status">
        <span>Lista para usarse sin internet.</span>
        <button className="aviso-cerrar" onClick={() => setListaSinInternet(false)} aria-label="Cerrar"><Icono nombre="cerrar" /></button>
      </div>
    )
  }

  return null
}
