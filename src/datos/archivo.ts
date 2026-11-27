// Descargar y compartir el archivo de respaldo desde el navegador.

export function descargarArchivo(texto: string, nombre: string): void {
  const url = URL.createObjectURL(new Blob([texto], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

// Chrome para Android no deja compartir archivos .json, pero sí .txt.
// Por eso, si hace falta, se comparte como .txt (la app lo importa igual).
function archivoCompartible(texto: string, nombre: string): File | undefined {
  if (typeof navigator.canShare !== 'function') return undefined
  const json = new File([texto], nombre, { type: 'application/json' })
  if (navigator.canShare({ files: [json] })) return json
  const txt = new File([texto], nombre.replace(/\.json$/, '.txt'), { type: 'text/plain' })
  if (navigator.canShare({ files: [txt] })) return txt
  return undefined
}

export function puedeCompartirArchivos(): boolean {
  return archivoCompartible('{}', 'prueba.json') !== undefined
}

// Devuelve true si se compartió; false si Miky cerró la ventana sin elegir.
export async function compartirArchivo(texto: string, nombre: string): Promise<boolean> {
  const archivo = archivoCompartible(texto, nombre)
  if (!archivo) throw new Error('Este navegador no permite compartir archivos.')
  try {
    await navigator.share({ files: [archivo], title: 'Respaldo de Estudio' })
    return true
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return false
    throw e
  }
}
