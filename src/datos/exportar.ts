// Lógica de los botones Exportar y Compartir, separada de la pantalla para poder probarla.

export type Mensaje = { tipo: 'ok' | 'error'; texto: string }

// Traduce un error a un motivo que se entienda. Siempre termina con el nombre técnico
// entre paréntesis, para que Miky pueda copiarlo si el problema se repite.
export function motivoError(e: unknown): string {
  const nombre = e instanceof Error || e instanceof DOMException ? e.name : ''
  const detalle = e instanceof Error || e instanceof DOMException ? e.message : String(e)
  const explicaciones: Record<string, string> = {
    NotAllowedError: 'el sistema no permitió compartir el archivo. Usa Exportar mientras tanto',
    InvalidStateError: 'todavía hay abierta una ventana de compartir anterior. Ciérrala, o cierra y vuelve a abrir la app',
    DataError: 'este tipo de archivo no se puede compartir desde aquí',
    QuotaExceededError: 'no queda espacio libre en el dispositivo',
    DatabaseClosedError: 'el almacenamiento de la app se cerró. Cierra y vuelve a abrir la app',
  }
  const explicacion = explicaciones[nombre] ?? (detalle || 'error desconocido')
  return nombre ? `${explicacion} (${nombre})` : explicacion
}

// Turnos: solo la última acción tocada puede mostrar su mensaje. Así, si una acción vieja
// (por ejemplo, una ventana de compartir que Android cerró tarde) termina después, no tapa
// el resultado de la más nueva.
export function crearTurnos() {
  let actual = 0
  return {
    nuevo() {
      const mio = ++actual
      return { vigente: () => mio === actual }
    },
  }
}

export type Dependencias = {
  descargar: (contenido: string | Blob, nombre: string) => void
  compartir: (texto: string, nombre: string) => Promise<boolean>
  marcar: () => Promise<void>
}

// Devuelve el mensaje a mostrar, o undefined si Miky cerró la ventana de compartir sin elegir.
export async function ejecutarExportacion(
  modo: 'descargar' | 'compartir',
  contenido: string | Blob, // Blob: respaldo con fuentes (solo se descarga)
  nombre: string,
  dep: Dependencias,
): Promise<Mensaje | undefined> {
  try {
    if (modo === 'descargar') dep.descargar(contenido, nombre)
    else if (typeof contenido !== 'string') throw new Error('El respaldo con fuentes solo se puede descargar.')
    else if (!(await dep.compartir(contenido, nombre))) return undefined
  } catch (e) {
    const accion = modo === 'descargar' ? 'descargar el archivo' : 'compartir el respaldo'
    return { tipo: 'error', texto: `No se pudo ${accion}: ${motivoError(e)}.` }
  }

  const hecho = modo === 'descargar' ? `Listo: se descargó “${nombre}”.` : 'Listo: respaldo compartido.'
  try {
    await dep.marcar()
  } catch (e) {
    return { tipo: 'error', texto: `${hecho} Pero no se pudo anotar la fecha del respaldo: ${motivoError(e)}.` }
  }
  return { tipo: 'ok', texto: hecho }
}
