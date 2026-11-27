import { useEffect, useState } from 'react'
import { medidorDeRecuerdo, type MedidorRecuerdo } from '../motor/memoria.ts'

// Las pantallas usan el medidor de recuerdo una vez listo (crearlo es asíncrono y muy rápido).
let listo: MedidorRecuerdo | undefined
const promesa = medidorDeRecuerdo().then((m) => (listo = m))

export function useMedidor(): MedidorRecuerdo | undefined {
  // El medidor es una función: se guarda envuelta para que React no la ejecute.
  const [medidor, setMedidor] = useState<{ f: MedidorRecuerdo } | undefined>(() => (listo ? { f: listo } : undefined))
  useEffect(() => {
    if (!medidor) void promesa.then((f) => setMedidor({ f }))
  }, [medidor])
  return medidor?.f
}

// La hora del momento en que se abrió la pantalla (fija mientras la miras).
export function useAhora(): Date {
  const [ahora] = useState(() => new Date())
  return ahora
}
