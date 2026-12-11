import type { ReactNode } from 'react'
import { NOMBRES_ESTADO, type EstadoTema } from '../motor/avance.ts'

// Cómo se muestra el avance: un círculo con el porcentaje y una etiqueta con el estado.

// "valor" de 0 a 100; null = todavía no hay repasos: el círculo queda vacío.
export function Circulo({ valor, nombre, conNombre, grande }: { valor: number | null; nombre: string; conNombre?: boolean; grande?: boolean }) {
  return (
    <span className="circulo-marco" role="img" aria-label={`${nombre}: ${valor === null ? 'todavía sin repasos' : `${valor}%`}`}>
      <span className={grande ? 'circulo grande' : 'circulo'}>
        {/* Con este radio la vuelta completa mide 100: el avance se dibuja con el mismo porcentaje. */}
        <svg viewBox="0 0 36 36" aria-hidden="true">
          <circle className="circulo-pista" cx="18" cy="18" r="15.9155" />
          {valor !== null && valor > 0 && <circle className="circulo-halo" cx="18" cy="18" r="15.9155" strokeDasharray={`${valor} 100`} />}
          {valor !== null && valor > 0 && <circle className="circulo-avance" cx="18" cy="18" r="15.9155" strokeDasharray={`${valor} 100`} />}
        </svg>
        {valor !== null && <span className="circulo-valor">{valor}%</span>}
      </span>
      {conNombre && <span className="circulo-nombre">{nombre}</span>}
    </span>
  )
}

export type Tono = 'gris' | 'claro' | 'verde' | 'ambar'

export const Etiqueta = ({ tono = 'gris', children }: { tono?: Tono; children: ReactNode }) => <span className={`etiqueta etiqueta-${tono}`}>{children}</span>

const TONOS: Record<EstadoTema, Tono> = { nuevo: 'gris', 'en-repaso': 'claro', dominado: 'verde', 'se-enfria': 'ambar' }

export const EtiquetaEstado = ({ estado }: { estado: EstadoTema }) => <Etiqueta tono={TONOS[estado]}>{NOMBRES_ESTADO[estado]}</Etiqueta>
