import { useSyncExternalStore } from 'react'

// Avisos con "Deshacer". Viven fuera de las pantallas: siguen a la vista aunque se cambie de pantalla,
// y cada borrado tiene su propio plazo.

export const SEGUNDOS_PARA_DESHACER = 10

export type AvisoDeshacer = { id: number; texto: string; deshacer: () => Promise<void> }

let avisos: AvisoDeshacer[] = []
let siguiente = 1
const oyentes = new Set<() => void>()

function cambiar(nuevos: AvisoDeshacer[]) {
  avisos = nuevos
  oyentes.forEach((f) => f())
}

export function ofrecerDeshacer(texto: string, deshacer: () => Promise<void>): void {
  const id = siguiente++
  cambiar([...avisos, { id, texto, deshacer }])
  setTimeout(() => quitarAviso(id), SEGUNDOS_PARA_DESHACER * 1000)
}

export const quitarAviso = (id: number) => cambiar(avisos.filter((a) => a.id !== id))

export function useAvisosDeshacer(): AvisoDeshacer[] {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f)
      return () => oyentes.delete(f)
    },
    () => avisos,
  )
}
