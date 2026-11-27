import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { guardarTope, leerTope } from '../datos/repaso.ts'
import { TOPE_MINUTOS_MAXIMO, TOPE_MINUTOS_MINIMO } from '../motor/reglas.ts'

// Ajuste del tope diario de repaso (hito 3, pregunta 3).
export default function AjusteTope() {
  const guardado = useLiveQuery(() => leerTope())
  if (guardado === undefined) return null
  return <Formulario key={guardado} guardado={guardado} />
}

function Formulario({ guardado }: { guardado: number }) {
  const [texto, setTexto] = useState(String(guardado))
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string }>()
  const valor = Number(texto)
  const cambiado = texto.trim() !== '' && valor !== guardado

  async function guardar(ev: FormEvent) {
    ev.preventDefault()
    try {
      await guardarTope(valor)
      setAviso({ tipo: 'ok', texto: `Listo: el tope ahora es ${valor} minutos al día.` })
    } catch (e) {
      setAviso({ tipo: 'error', texto: e instanceof Error ? e.message : 'No se pudo guardar.' })
    }
  }

  return (
    <form className="tarjeta pila" onSubmit={guardar} noValidate>
      <label className="campo">
        <span>Tope diario de repaso (minutos)</span>
        <input
          inputMode="numeric"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value)
            setAviso(undefined)
          }}
        />
        <small className="tenue">
          Cuánto tiempo, como máximo, se va cada día en repasar lo de días anteriores (de {TOPE_MINUTOS_MINIMO} a{' '}
          {TOPE_MINUTOS_MAXIMO}). Lo que no entra pasa a los días siguientes, sin acumularse. Si llevas 3 días o más sin
          estudiar, el primer día de vuelta se usa la mitad.
        </small>
      </label>
      <button type="submit" className="boton-secundario" disabled={!cambiado}>Guardar tope</button>
      {aviso && <p className={aviso.tipo === 'ok' ? 'exito' : 'error'} role="status">{aviso.texto}</p>}
    </form>
  )
}
