// Frases con números, para que el singular y el plural salgan bien en todas las pantallas.

export const contar = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

export const minutos = (n: number) => contar(n, 'minuto', 'minutos')

// "unos 8 minutos", pero "cerca de 1 minuto".
export const unosMinutos = (n: number) => (n === 1 ? 'cerca de 1 minuto' : `unos ${minutos(n)}`)
