import type { PDFPageProxy } from 'pdfjs-dist'
import { leerPdf, type DocumentoPdf, type ResultadoPdf } from './leerPdf.ts'

// Piezas que solo funcionan en el navegador: abrir el PDF con pdf.js y reducir fotos.
// pdf.js se carga solo cuando hace falta (al subir un PDF), para que la app abra rápido.

async function abrirPdf(archivo: Blob) {
  const [pdfjs, { default: urlTrabajador }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = urlTrabajador
  return pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()), verbosity: 0 })
}

export async function leerPdfEnNavegador(archivo: Blob, alAvanzar?: (hechas: number, total: number) => void): Promise<ResultadoPdf> {
  const tarea = await abrirPdf(archivo)
  try {
    return await leerPdf((await tarea.promise) as unknown as DocumentoPdf, alAvanzar)
  } finally {
    await tarea.destroy()
  }
}

// Deja el PDF abierto para dibujar páginas de a una (vista "Diapositivas"), en el orden en que se piden.
// Así no se vuelve a abrir el archivo por cada miniatura. Hay que llamar a cerrar() al salir.
export type Dibujante = { dibujar: (numero: number, lado: number, vigente?: () => boolean) => Promise<Blob | undefined>; cerrar: () => void }

export function abrirDibujante(archivo: Blob): Dibujante {
  const tarea = abrirPdf(archivo)
  tarea.catch(() => {}) // el error se entrega al dibujar la primera página
  let cola: Promise<unknown> = Promise.resolve()
  let cerrado = false
  return {
    // "vigente" se mira al llegar su turno: si la miniatura ya no está a la vista, se salta.
    dibujar(numero, lado, vigente = () => true) {
      const turno = cola.then(async () => {
        if (cerrado || !vigente()) return undefined
        const doc = await (await tarea).promise
        if (cerrado) return undefined
        const lienzo = await dibujarPagina(await doc.getPage(numero), lado)
        const datos = await aJpeg(lienzo)
        lienzo.width = lienzo.height = 0 // libera memoria en el celular
        return datos ?? undefined
      })
      cola = turno.catch(() => {}) // un fallo no detiene a las demás
      return turno
    },
    cerrar() {
      cerrado = true
      void cola.then(async () => (await tarea).destroy()).catch(() => {})
    },
  }
}

async function dibujarPagina(pagina: PDFPageProxy, lado: number): Promise<HTMLCanvasElement> {
  const base = pagina.getViewport({ scale: 1 })
  const vista = pagina.getViewport({ scale: lado / Math.max(base.width, base.height) })
  const lienzo = document.createElement('canvas')
  lienzo.width = Math.floor(vista.width)
  lienzo.height = Math.floor(vista.height)
  await pagina.render({ canvas: lienzo, viewport: vista }).promise
  pagina.cleanup()
  return lienzo
}

const aJpeg = (lienzo: HTMLCanvasElement) => new Promise<Blob | null>((ok) => lienzo.toBlob(ok, 'image/jpeg', 0.8))

export type ImagenDePagina = { numero: number; datos: Blob; ancho: number; alto: number; enBlanco: boolean }

// Dibuja algunas páginas del PDF como imágenes JPEG (lado más largo = "lado") para que la IA las lea.
// También mira si la página está prácticamente en blanco, para descartarla sin gastar.
export async function imagenesDePaginas(archivo: Blob, numeros: number[], lado: number, alAvanzar?: (hechas: number, total: number) => void): Promise<ImagenDePagina[]> {
  const tarea = await abrirPdf(archivo)
  try {
    const doc = await tarea.promise
    const imagenes: ImagenDePagina[] = []
    for (const [i, numero] of numeros.entries()) {
      const lienzo = await dibujarPagina(await doc.getPage(numero), lado)
      const enBlanco = casiEnBlanco(lienzo)
      const datos = await aJpeg(lienzo)
      if (!datos) throw new Error(`No se pudo preparar la imagen de la página ${numero}.`)
      imagenes.push({ numero, datos, ancho: lienzo.width, alto: lienzo.height, enBlanco })
      lienzo.width = lienzo.height = 0 // libera memoria en el celular
      alAvanzar?.(i + 1, numeros.length)
    }
    return imagenes
  } finally {
    await tarea.destroy()
  }
}

// "Casi en blanco": menos del 0,5% de los puntos se distinguen del color de fondo.
// Se mira una versión pequeña de la página (rápido y suficiente para esto).
function casiEnBlanco(lienzo: HTMLCanvasElement): boolean {
  const ancho = 120
  const alto = Math.max(1, Math.round((lienzo.height / lienzo.width) * ancho))
  const chico = document.createElement('canvas')
  chico.width = ancho
  chico.height = alto
  const ctx = chico.getContext('2d', { willReadFrequently: true })
  if (!ctx) return false
  ctx.drawImage(lienzo, 0, 0, ancho, alto)
  const { data } = ctx.getImageData(0, 0, ancho, alto)
  // Fondo = el color más frecuente (redondeado).
  const conteo = new Map<number, number>()
  for (let i = 0; i < data.length; i += 4) {
    const clave = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4)
    conteo.set(clave, (conteo.get(clave) ?? 0) + 1)
  }
  const fondo = [...conteo.entries()].sort((a, b) => b[1] - a[1])[0][0]
  const [fr, fg, fb] = [((fondo >> 8) & 15) * 16 + 8, ((fondo >> 4) & 15) * 16 + 8, (fondo & 15) * 16 + 8]
  let distintos = 0
  for (let i = 0; i < data.length; i += 4) {
    if (Math.abs(data[i] - fr) > 40 || Math.abs(data[i + 1] - fg) > 40 || Math.abs(data[i + 2] - fb) > 40) distintos++
  }
  return distintos / (ancho * alto) < 0.005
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
