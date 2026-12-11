import { useState } from 'react'
import { Icono } from './Icono.tsx'
import { quitarAviso, useAvisosDeshacer } from './deshacer.ts'

export default function AvisosDeshacer() {
  const avisos = useAvisosDeshacer()
  const [error, setError] = useState('')
  if (avisos.length === 0 && !error) return null
  return (
    <div className="avisos-deshacer" role="status">
      {error && (
        <div className="aviso">
          <span className="error">{error}</span>
          <button type="button" className="aviso-cerrar" aria-label="Cerrar aviso" onClick={() => setError('')}><Icono nombre="cerrar" /></button>
        </div>
      )}
      {avisos.map((a) => (
        <div key={a.id} className="aviso">
          <span>{a.texto}</span>
          <button
            type="button"
            className="aviso-boton"
            onClick={async () => {
              quitarAviso(a.id)
              try {
                await a.deshacer()
              } catch (e) {
                setError(`No se pudo deshacer: ${e instanceof Error ? e.message : String(e)}`)
              }
            }}
          >
            Deshacer
          </button>
        </div>
      ))}
    </div>
  )
}
