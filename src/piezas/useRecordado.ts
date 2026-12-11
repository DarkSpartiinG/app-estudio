import { useState } from 'react'

// Un sí/no que se recuerda mientras la app está abierta (por ejemplo, si una sección está plegada),
// para que al volver de otra pantalla todo siga como estaba.
export function useRecordado(clave: string, inicial: boolean): [boolean, (valor: boolean) => void] {
  const [valor, setValor] = useState(() => {
    try {
      return (sessionStorage.getItem(clave) ?? String(inicial)) === 'true'
    } catch {
      return inicial
    }
  })
  return [
    valor,
    (nuevo) => {
      setValor(nuevo)
      try {
        sessionStorage.setItem(clave, String(nuevo))
      } catch {
        // Sin almacenamiento: solo no se recuerda.
      }
    },
  ]
}
