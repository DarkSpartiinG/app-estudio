import { leerPdf, type DocumentoPdf, type ResultadoPdf } from './leerPdf.ts'

// Piezas que solo funcionan en el navegador: abrir el PDF con pdf.js y reducir fotos.
// pdf.js se carga solo cuando hace falta (al subir un PDF), para que la app abra rápido.

export async function leerPdfEnNavegador(archivo: Blob, alAvanzar?: (hechas: number, total: number) => void): Promise<ResultadoPdf> {
  const [pdfjs, { default: urlTrabajador }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = urlTrabajador
  const tarea = pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()), verbosity: 0 })
  const doc = await tarea.promise
  try {
    return await leerPdf(doc as unknown as DocumentoPdf, alAvanzar)
  } finally {
    await tarea.destroy()
  }
}

// Fotos: el lado más largo queda en 2000 píxeles como máximo, en JPEG.
// Así se siguen leyendo bien, pero ocupan unas 5 a 10 veces menos.
export const LADO_MAXIMO = 2000
export const CALIDAD_JPEG = 0.85

export async function reducirImagen(archivo: Blob): Promise<Blob> {
  let imagen: ImageBitmap
  try {
    imagen = await createImageBitmap(archivo, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('No se pudo abrir la foto. Prueba con una foto JPG o PNG.')
  }
  const escala = Math.min(1, LADO_MAXIMO / Math.max(imagen.width, imagen.height))
  const ancho = Math.round(imagen.width * escala)
  const alto = Math.round(imagen.height * escala)
  const lienzo = document.createElement('canvas')
  lienzo.width = ancho
  lienzo.height = alto
  const ctx = lienzo.getContext('2d')
  if (!ctx) throw new Error('No se pudo preparar la foto.')
  ctx.fillStyle = '#fff' // las fotos con fondo transparente quedan sobre blanco
  ctx.fillRect(0, 0, ancho, alto)
  ctx.drawImage(imagen, 0, 0, ancho, alto)
  imagen.close()
  const reducida = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/jpeg', CALIDAD_JPEG))
  // Si por algún motivo no se achica, se queda la original.
  return reducida && reducida.size < archivo.size ? reducida : archivo
}

export function tamanoLegible(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
}
