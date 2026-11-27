import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, pedirAlmacenamientoPersistente } from '../datos/db.ts'
import { compartirArchivo, descargarArchivo, puedeCompartirArchivos } from '../datos/archivo.ts'
import { fechaLegible } from '../datos/fechas.ts'
import { crearTurnos, ejecutarExportacion, motivoError, type Mensaje } from '../datos/exportar.ts'
import {
  crearRespaldo,
  DIAS_AVISO_RESPALDO,
  ErrorRespaldo,
  leerRespaldo,
  marcarRespaldo,
  necesitaRespaldo,
  nombreArchivo,
  restaurarRespaldo,
  resumirRespaldo,
  type Respaldo,
} from '../datos/respaldo.ts'
import AjusteTope from './AjusteTope.tsx'

export default function Ajustes() {
  const totalCursos = useLiveQuery(() => db.cursos.count())
  const ultimo = useLiveQuery(async () => (await db.dispositivo.get('ultimoRespaldo'))?.valor ?? null)
  const [mensaje, setMensaje] = useState<Mensaje>()
  const [porImportar, setPorImportar] = useState<Respaldo>()
  const [protegidos, setProtegidos] = useState<boolean>()
  const entradaArchivo = useRef<HTMLInputElement>(null)
  const turnos = useRef(crearTurnos()).current
  const compartir = puedeCompartirArchivos()

  // El respaldo se prepara apenas se abre Ajustes y se rehace solo si cambian los datos.
  // Así, al tocar Compartir, la ventana de Android se abre en el mismo instante del toque:
  // si la app espera antes de abrirla, Android puede negarse (NotAllowedError).
  // Si falla, se guarda el motivo en vez de romper la pantalla.
  const preparacion = useLiveQuery(() =>
    crearRespaldo().then(
      (respaldo) => ({ respaldo, error: undefined }),
      (e: unknown) => ({ respaldo: undefined, error: motivoError(e) }),
    ),
  )
  const preparado = preparacion?.respaldo
  const errorPreparar = preparacion?.error

  useEffect(() => {
    void pedirAlmacenamientoPersistente().then(setProtegidos)
  }, [])

  async function exportar(modo: 'descargar' | 'compartir') {
    const turno = turnos.nuevo()
    setMensaje(undefined)
    if (!preparado) {
      setMensaje({ tipo: 'error', texto: `No se pudo preparar el respaldo: ${errorPreparar ?? 'todavía se está preparando. Espera un segundo y vuelve a tocar'}.` })
      return
    }
    // Sin "await" antes de compartir: se arma el archivo en este mismo instante.
    const texto = JSON.stringify({ ...preparado, creado: new Date().toISOString() })
    const resultado = await ejecutarExportacion(modo, texto, nombreArchivo(), {
      descargar: descargarArchivo,
      compartir: compartirArchivo,
      marcar: () => marcarRespaldo(),
    })
    if (turno.vigente()) setMensaje(resultado)
  }

  async function elegirArchivo(ev: ChangeEvent<HTMLInputElement>) {
    const turno = turnos.nuevo()
    const archivo = ev.target.files?.[0]
    ev.target.value = '' // permite volver a elegir el mismo archivo
    if (!archivo) return
    setMensaje(undefined)
    try {
      const respaldo = leerRespaldo(await archivo.text())
      if (turno.vigente()) setPorImportar(respaldo)
    } catch (e) {
      if (!turno.vigente()) return
      setMensaje({ tipo: 'error', texto: e instanceof ErrorRespaldo ? e.message : `No se pudo leer el archivo: ${motivoError(e)}.` })
    }
  }

  async function confirmarImportacion() {
    if (!porImportar) return
    const turno = turnos.nuevo()
    setMensaje(undefined)
    let resultado: Mensaje
    try {
      await restaurarRespaldo(porImportar)
      resultado = { tipo: 'ok', texto: 'Listo: se recuperaron los datos del respaldo.' }
    } catch (e) {
      resultado = { tipo: 'error', texto: `No se pudo importar: ${motivoError(e)}. Tus datos quedaron como estaban.` }
    }
    setPorImportar(undefined)
    if (turno.vigente()) setMensaje(resultado)
  }

  const resumen = porImportar ? resumirRespaldo(porImportar) : undefined
  const avisar = totalCursos !== undefined && ultimo !== undefined && necesitaRespaldo(totalCursos > 0, ultimo ?? undefined)

  return (
    <section className="pantalla">
      <h1>Ajustes</h1>

      <h2>Respaldo</h2>
      <p className="tenue">
        Guarda todos tus datos en un archivo, para no perderlos y para pasarlos entre el celular y la laptop.
      </p>

      {avisar && (
        <div className="tarjeta sugerencia" role="status">
          {ultimo
            ? `Pasaron ${DIAS_AVISO_RESPALDO} días o más desde tu último respaldo. Conviene hacer uno.`
            : 'Todavía no has hecho ningún respaldo. Conviene hacer uno.'}
        </div>
      )}

      <div className="tarjeta pila">
        <p className="sin-margen tenue">
          Último respaldo en este dispositivo: {ultimo ? fechaLegible(ultimo) : 'nunca'}
        </p>
        <button className="boton-principal" onClick={() => exportar('descargar')}>Exportar (descargar archivo)</button>
        {compartir && (
          <button className="boton-secundario" onClick={() => exportar('compartir')}>
            Compartir respaldo (Drive, WhatsApp, correo…)
          </button>
        )}
        <button className="boton-secundario" onClick={() => entradaArchivo.current?.click()}>Importar respaldo…</button>
        <input
          ref={entradaArchivo}
          type="file"
          accept=".json,.txt,application/json,text/plain"
          hidden
          onChange={elegirArchivo}
        />
      </div>

      {resumen && (
        <div className="tarjeta peligro pila" role="alertdialog" aria-label="Confirmar importación">
          <p className="sin-margen">
            Este respaldo es del <strong>{fechaLegible(resumen.creado)}</strong> y trae{' '}
            <strong>{resumen.cursos} {resumen.cursos === 1 ? 'curso' : 'cursos'}</strong>
            {resumen.enMantenimiento > 0 && ` (${resumen.enMantenimiento} en mantenimiento)`}.
          </p>
          <p className="sin-margen">
            Al importarlo se <strong>reemplaza todo</strong> lo que hay ahora en este dispositivo
            {totalCursos ? ` (${totalCursos} ${totalCursos === 1 ? 'curso' : 'cursos'})` : ''}. Si no estás seguro,
            cancela y exporta primero lo que tienes.
          </p>
          <div className="fila-botones">
            <button className="boton-secundario" onClick={() => setPorImportar(undefined)}>Cancelar</button>
            <button className="boton-peligro" onClick={confirmarImportacion}>Reemplazar todo</button>
          </div>
        </div>
      )}

      {mensaje && (
        <p className={mensaje.tipo === 'ok' ? 'exito' : 'error'} role="status">{mensaje.texto}</p>
      )}

      {protegidos !== undefined && (
        <p className="tenue">
          {protegidos
            ? 'El navegador no borrará tus datos aunque le falte espacio.'
            : 'El navegador todavía no garantiza guardar tus datos si le falta espacio. Instalar la app ayuda; igual, haz respaldos.'}
        </p>
      )}

      <h2>Repaso diario</h2>
      <AjusteTope />

      <h2>Más ajustes</h2>
      <div className="tarjeta vacia">
        La meta de recuerdo se cambia dentro de cada curso. El premio de ocio, el tono y la clave de la IA llegan en sus hitos.
      </div>
    </section>
  )
}
