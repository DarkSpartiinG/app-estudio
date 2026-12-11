// Cálculos para ordenar una lista arrastrando (sin pantalla, para poder probarlos solos).

// A qué posición va la fila "desde" si se la movió "dy" píxeles: cambia de lugar cuando su centro
// pasa el centro de otra fila. Las filas pueden tener alturas distintas (nombres de 1 o 2 líneas).
export function posicionDestino(alturas: number[], desde: number, dy: number): number {
  let arriba = 0
  const centros = alturas.map((alto) => {
    const centro = arriba + alto / 2
    arriba += alto
    return centro
  })
  const centro = centros[desde] + dy
  let destino = desde
  while (destino < alturas.length - 1 && centro > centros[destino + 1]) destino++
  while (destino > 0 && centro < centros[destino - 1]) destino--
  return destino
}

// Cuánto se corre cada una de las otras filas para hacerle sitio a la que se arrastra.
export function corrimiento(i: number, desde: number, hasta: number, alto: number): number {
  if (i > desde && i <= hasta) return -alto
  if (i < desde && i >= hasta) return alto
  return 0
}

// La lista con el elemento "desde" puesto en la posición "hasta".
export function conMovido<T>(lista: T[], desde: number, hasta: number): T[] {
  const nueva = [...lista]
  nueva.splice(hasta, 0, ...nueva.splice(desde, 1))
  return nueva
}
