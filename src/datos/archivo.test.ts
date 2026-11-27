import { afterEach, describe, expect, it, vi } from 'vitest'
import { archivoParaCompartir, compartirArchivo, puedeCompartirArchivos } from './archivo.ts'
import { crearRespaldo, leerRespaldo, nombreArchivo } from './respaldo.ts'

// Imita a Chrome para Android (ShareServiceImpl.java): canShare() dice "sí" sin mirar
// el tipo de archivo, y share() rechaza con NotAllowedError si la extensión o el tipo
// no están permitidos. Aquí van solo los permitidos que importan para el respaldo.
function simularChromeAndroid() {
  const compartidos: File[] = []
  vi.stubGlobal('navigator', {
    canShare: (datos: ShareData) => Boolean(datos.files?.length),
    share: async (datos: ShareData) => {
      for (const f of datos.files ?? []) {
        const extension = f.name.split('.').pop() ?? ''
        if (!['txt', 'text'].includes(extension) || f.type !== 'text/plain') {
          throw new DOMException('Permission denied', 'NotAllowedError')
        }
        compartidos.push(f)
      }
    },
  })
  return compartidos
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Compartir en Chrome para Android', () => {
  it('el archivo compartido es .txt con tipo text/plain (Chrome rechaza .json)', () => {
    const f = archivoParaCompartir('{}', 'respaldo-estudio-2026-11-27.json')
    expect(f.name).toBe('respaldo-estudio-2026-11-27.txt')
    expect(f.type).toBe('text/plain')
  })

  it('compartir funciona aunque canShare() diga "sí" a cualquier tipo', async () => {
    const compartidos = simularChromeAndroid()
    expect(puedeCompartirArchivos()).toBe(true)
    expect(await compartirArchivo('{"a":1}', 'respaldo-estudio-2026-11-27.json')).toBe(true)
    expect(compartidos.map((f) => f.name)).toEqual(['respaldo-estudio-2026-11-27.txt'])
  })

  it('el .txt compartido se puede volver a importar', async () => {
    const compartidos = simularChromeAndroid()
    const texto = JSON.stringify(await crearRespaldo())
    await compartirArchivo(texto, nombreArchivo(new Date(2026, 10, 27, 9, 21)))
    expect(compartidos[0].name).toBe('respaldo-estudio-2026-11-27-0921.txt')
    expect(leerRespaldo(await compartidos[0].text()).app).toBe('app-estudio')
  })

  it('si el navegador no puede compartir archivos, el botón no aparece', () => {
    vi.stubGlobal('navigator', {})
    expect(puedeCompartirArchivos()).toBe(false)
  })
})
