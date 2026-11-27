// Descargar y compartir el archivo de respaldo desde el navegador.

export function descargarArchivo(contenido: string | Blob, nombre: string): void {
  const url = URL.createObjectURL(typeof contenido === 'string' ? new Blob([contenido], { type: 'application/json' }) : contenido)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

// Chrome (en Android y en la laptop) solo deja compartir algunos tipos de archivo, y .json
// no está en su lista; .txt con tipo "text/plain" sí. Revisa las dos cosas: la extensión
// y el tipo. Ojo: navigator.canShare() NO revisa el tipo de archivo. Dice "sí" a un .json,
// y después share() falla con NotAllowedError ("Permission denied").
// Fuente: Chromium, ShareServiceImpl.java (Android) y share_service_impl.cc (laptop).
// Por eso SIEMPRE se comparte como .txt. Por dentro es el mismo respaldo y la app lo importa igual.
export function archivoParaCompartir(texto: string, nombre: string): File {
  const base = nombre.replace(/\.json$/i, '')
  return new File([texto], `${base}.txt`, { type: 'text/plain' })
}

export function puedeCompartirArchivos(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') return false
  return navigator.canShare({ files: [archivoParaCompartir('{}', 'prueba.json')] })
}

// Devuelve true si se compartió; false si Miky cerró la ventana sin elegir.
export async function compartirArchivo(texto: string, nombre: string): Promise<boolean> {
  const archivo = archivoParaCompartir(texto, nombre)
  if (!puedeCompartirArchivos()) throw new Error('Este navegador no permite compartir archivos.')
  try {
    await navigator.share({ files: [archivo], title: 'Respaldo de Estudio' })
    return true
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return false
    throw e
  }
}
