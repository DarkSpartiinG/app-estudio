import { useEffect, useRef, useState, type FormEvent, type SyntheticEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { borrarTema, moverTemaA, perdidasDelTema, renombrarTema, restaurarTema, type Perdidas } from '../datos/temario.ts'
import type { Tema } from '../datos/tipos.ts'
import { Icono } from '../piezas/Icono.tsx'
import { ofrecerDeshacer } from '../piezas/deshacer.ts'

// Menú de un tema en "Organizar": renombrar, mover o eliminar (siempre con confirmación).

const MS_ANTES_DE_CONFIRMAR = 600 // un doble toque en "Eliminar" no llega a confirmar

const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : 'No se pudo hacer. Inténtalo de nuevo.')

type Props = { tema: Tema; temas: Tema[]; alCerrar: () => void }

export default function MenuTema({ tema, temas, alCerrar }: Props) {
  const ventana = useRef<HTMLDialogElement>(null)
  const tocada = useRef(false)
  const [vista, setVista] = useState<'menu' | 'renombrar' | 'mover' | 'eliminar'>('menu')
  useEffect(() => {
    const d = ventana.current
    d?.showModal()
    return () => d?.close()
  }, [])

  // Al levantar el dedo después de mantener presionado no se elige nada: solo valen los toques que
  // empezaron dentro de la ventana (detail 0 = teclado).
  const filtrar = (e: SyntheticEvent<HTMLDialogElement, MouseEvent>) => {
    if (!tocada.current && e.nativeEvent.detail !== 0) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  return (
    <dialog
      ref={ventana}
      className="dialogo"
      aria-label={`Opciones de ${tema.nombre}`}
      onPointerDownCapture={() => (tocada.current = true)}
      onClickCapture={filtrar}
      onClick={(e) => e.target === e.currentTarget && alCerrar()} // tocar afuera cierra
      onCancel={(e) => {
        // Escape, o "atrás" en el celular
        e.preventDefault()
        alCerrar()
      }}
      onContextMenu={(e) => !(e.target instanceof HTMLInputElement) && e.preventDefault()}
    >
      <div className="dialogo-contenido">
        {vista === 'menu' && (
          <>
            <strong>{tema.nombre}</strong>
            <button type="button" className="boton-secundario" onClick={() => setVista('renombrar')}>Renombrar</button>
            {temas.length > 1 && <button type="button" className="boton-secundario" onClick={() => setVista('mover')}>Mover…</button>}
            <button type="button" className="boton-secundario" onClick={alCerrar}>Cancelar</button>
            <button type="button" className="boton-peligro-suave dialogo-separado" onClick={() => setVista('eliminar')}><Icono nombre="papelera" />Eliminar…</button>
          </>
        )}
        {vista === 'renombrar' && <Renombrar tema={tema} alCerrar={alCerrar} />}
        {vista === 'mover' && <Mover tema={tema} temas={temas} alCerrar={alCerrar} />}
        {vista === 'eliminar' && <Eliminar tema={tema} alCerrar={alCerrar} />}
      </div>
    </dialog>
  )
}

function Renombrar({ tema, alCerrar }: Omit<Props, 'temas'>) {
  const [nombre, setNombre] = useState(tema.nombre)
  const [error, setError] = useState('')
  async function guardar(ev: FormEvent) {
    ev.preventDefault()
    try {
      await renombrarTema(tema.id, nombre)
      alCerrar()
    } catch (e) {
      setError(mensajeDe(e))
    }
  }
  return (
    <form className="pila" onSubmit={guardar}>
      <label className="campo">
        <span>Nombre del tema</span>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="fila-botones">
        <button type="button" className="boton-secundario" onClick={alCerrar}>Cancelar</button>
        <button type="submit" className="boton-secundario">Guardar</button>
      </div>
    </form>
  )
}

function Mover({ tema, temas, alCerrar }: Props) {
  const [error, setError] = useState('')
  const i = temas.findIndex((t) => t.id === tema.id)
  const otros = temas.filter((t) => t.id !== tema.id)
  async function a(posicion: number) {
    try {
      await moverTemaA(tema.id, posicion)
      alCerrar()
    } catch (e) {
      setError(mensajeDe(e))
    }
  }
  return (
    <>
      <strong>Mover “{tema.nombre}”</strong>
      <button type="button" className="boton-secundario" disabled={i === 0} onClick={() => a(0)}>Al principio</button>
      <button type="button" className="boton-secundario" disabled={i === temas.length - 1} onClick={() => a(otros.length)}>Al final</button>
      <label className="campo">
        <span>Después de…</span>
        {/* La posición se cuenta sin el tema que se mueve. */}
        <select value="" onChange={(e) => a(otros.findIndex((t) => t.id === e.target.value) + 1)}>
          <option value="" disabled>Elige un tema</option>
          {otros.map((t) => <option key={t.id} value={t.id}>{temas.indexOf(t) + 1}. {t.nombre}</option>)}
        </select>
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="boton-secundario" onClick={alCerrar}>Cancelar</button>
    </>
  )
}

const preguntas = (n: number) => (n === 1 ? '1 pregunta' : `${n} preguntas`)

function Detalle({ p }: { p: Perdidas }) {
  const total = p.aprobadas + p.porRevisar
  if (total === 0) return <p className="sin-margen">Este tema no tiene preguntas. Tus fuentes no se borran.</p>
  const desglose = p.porRevisar > 0 ? ` (${p.aprobadas} ${p.aprobadas === 1 ? 'aprobada' : 'aprobadas'} y ${p.porRevisar} por revisar)` : ''
  return (
    <p className="sin-margen">
      {total === 1 ? 'Se perderá ' : 'Se perderán '}
      <strong className="error">{preguntas(total)}</strong>
      {desglose}
      {p.repasos > 0 && <> y su historial de {p.repasos === 1 ? '1 repaso' : `${p.repasos} repasos`}</>}. Tus fuentes no se borran.
    </p>
  )
}

function Eliminar({ tema, alCerrar }: Omit<Props, 'temas'>) {
  const perdidas = useLiveQuery(() => perdidasDelTema(tema.id), [tema.id])
  const [listo, setListo] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const reloj = setTimeout(() => setListo(true), MS_ANTES_DE_CONFIRMAR)
    return () => clearTimeout(reloj)
  }, [])
  async function eliminar() {
    setOcupado(true)
    try {
      const copia = await borrarTema(tema.id)
      if (copia) ofrecerDeshacer(`Se eliminó “${tema.nombre}”.`, () => restaurarTema(copia))
      alCerrar()
    } catch (e) {
      setError(mensajeDe(e))
      setOcupado(false)
    }
  }
  return (
    <>
      <strong>¿Eliminar “{tema.nombre}”?</strong>
      {perdidas && <Detalle p={perdidas} />}
      <p className="tenue sin-margen">Después de eliminarlo tendrás 10 segundos para deshacerlo.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="fila-botones">
        <button type="button" className="boton-secundario" onClick={alCerrar}>Cancelar</button>
        <button type="button" className="boton-peligro" disabled={!listo || !perdidas || ocupado} onClick={eliminar}><Icono nombre="papelera" />Sí, eliminar</button>
      </div>
    </>
  )
}
