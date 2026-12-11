import { asignarTemas } from '../datos/fuentes.ts'
import type { Parte, Tema } from '../datos/tipos.ts'

// Elige a qué tema va una parte (un capítulo, una sección o una foto).
export default function SelectorTema({ parte, temas }: { parte: Parte; temas: Tema[] }) {
  const actual = parte.temaIds.find((t) => temas.some((x) => x.id === t)) ?? ''
  const extra = parte.temaIds.length - (actual ? 1 : 0)
  return (
    <label className="selector-tema">
      <span className="tenue">Tema:</span>
      <select
        value={actual}
        onChange={(e) => {
          // Se cambia el tema principal y se conservan los demás (si una parte va en varios temas).
          const otros = parte.temaIds.filter((t) => t !== actual)
          void asignarTemas(parte.id, e.target.value ? [e.target.value, ...otros] : otros)
        }}
      >
        <option value="">Sin tema</option>
        {temas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
      </select>
      {extra > 0 && <span className="tenue">y {extra} más</span>}
    </label>
  )
}
