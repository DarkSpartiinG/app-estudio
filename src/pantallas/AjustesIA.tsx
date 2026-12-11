import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../datos/db.ts'
import { probarProveedor } from '../datos/generar.ts'
import { borrarProveedor, guardarAjusteGasto, guardarModo, guardarProveedor, leerAjusteGasto, leerModo, marcarApto, resumenGasto } from '../datos/ia.ts'
import type { ConfigProveedor } from '../datos/tipos.ts'
import type { ModoIA } from '../ia/politica.ts'
import { FECHA_PRECIOS, MODELO_POR_DEFECTO, MODELOS, solesLegible } from '../ia/precios.ts'
import type { PreguntaGenerada } from '../ia/preguntas.ts'
import { NOMBRES_PROVEEDOR, textoDeError, type IdProveedor } from '../ia/tipos.ts'
import { fechaLegible } from '../datos/fechas.ts'
import { useConfirmarPago } from './ConfirmarPago.tsx'
import { Icono } from '../piezas/Icono.tsx'

const mensajeDe = textoDeError

// Dónde crear cada clave (las cuentas las crea Miky).
const DONDE: Record<IdProveedor, { url: string; nota: string }> = {
  groq: { url: 'https://console.groq.com/keys', nota: 'No usa tus textos para entrenar. Tiene capa gratis.' },
  gemini: {
    url: 'https://aistudio.google.com/apikey',
    nota: 'Lee fotos. En la capa gratis, Google puede usar lo que envías para mejorar sus productos y pueden leerlo personas.',
  },
  claude: { url: 'https://console.anthropic.com/settings/keys', nota: 'No tiene capa gratis: cada uso cuesta (muy poco). Pon también un límite de gasto en su consola.' },
}

export default function AjustesIA() {
  const proveedores = useLiveQuery(() => db.proveedores.toArray())
  const modo = useLiveQuery(() => leerModo())
  if (!proveedores || !modo) return null
  const porId = new Map(proveedores.map((p) => [p.id, p]))

  return (
    <div className="pila">
      <p className="tenue sin-margen">
        Cuando uses la IA, se envía al proveedor el texto de la parte de tus fuentes que haga falta (y la foto, si es una foto). Tus claves se guardan solo en
        este dispositivo y no van en el respaldo.
      </p>

      <label className="campo">
        <span>Qué proveedor usar</span>
        <select value={modo} onChange={(e) => guardarModo(e.target.value as ModoIA)}>
          <option value="auto">Automático: el más barato que funcione bien</option>
          {(['groq', 'gemini', 'claude'] as const).map((id) => (
            <option key={id} value={id}>Solo {NOMBRES_PROVEEDOR[id]}</option>
          ))}
        </select>
        <small className="tenue">
          En automático se usa primero lo gratis; si se acaba, el de pago más barato, y antes de gastar dinero real la app te pregunta.
        </small>
      </label>

      {(['groq', 'gemini', 'claude'] as const).map((id) => (
        <TarjetaProveedor key={id} id={id} config={porId.get(id)} />
      ))}

      <Gasto />
    </div>
  )
}

function TarjetaProveedor({ id, config }: { id: IdProveedor; config?: ConfigProveedor }) {
  // Cada tarjeta tiene su propio aviso de pago, para que aparezca junto al botón que se tocó.
  const { confirmarPago, aviso: avisoPago, esperandoConfirmacion } = useConfirmarPago()
  const [clave, setClave] = useState('')
  const [modelo, setModelo] = useState(config?.modelo ?? MODELO_POR_DEFECTO[id])
  const [dePago, setDePago] = useState(config?.dePago ?? id === 'claude')
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string }>()
  const [quitando, setQuitando] = useState(false)
  const [probando, setProbando] = useState(false)
  const [muestra, setMuestra] = useState<PreguntaGenerada[]>()
  const modelos = MODELOS.filter((m) => m.proveedor === id)
  const ahora = useState(() => new Date())[0]

  async function guardar(ev: FormEvent) {
    ev.preventDefault()
    try {
      if (!config && !clave.trim()) throw new Error('Escribe la clave.')
      await guardarProveedor(id, { clave: clave.trim() || undefined, modelo, dePago })
      setClave('')
      setAviso({ tipo: 'ok', texto: 'Guardado. Haz la prueba de calidad para que la app lo use en automático.' })
    } catch (e) {
      setAviso({ tipo: 'error', texto: mensajeDe(e) })
    }
  }

  async function probar() {
    setProbando(true)
    setAviso(undefined)
    setMuestra(undefined)
    try {
      const r = await probarProveedor(id, { confirmarPago })
      setMuestra(r.preguntas)
    } catch (e) {
      setAviso({ tipo: 'error', texto: mensajeDe(e) })
    } finally {
      // Pase lo que pase, el botón vuelve a quedar disponible.
      setProbando(false)
    }
  }

  const estado = !config?.clave
    ? 'Sin clave'
    : config.apto === true
      ? 'Listo: pasó la prueba de calidad'
      : config.apto === false
        ? 'No pasó la prueba de calidad: no se usa en automático'
        : 'Clave guardada: falta la prueba de calidad'
  const agotado = config?.agotadoHasta && !config.dePago && new Date(config.agotadoHasta) > ahora

  return (
    <form className="tarjeta pila" onSubmit={guardar} noValidate>
      <div className="cabecera-proveedor">
        <strong>{NOMBRES_PROVEEDOR[id]}</strong>
        <span className={config?.apto === true ? 'exito' : 'tenue'}>{estado}</span>
      </div>
      <small className="tenue">{DONDE[id].nota}</small>
      {agotado && <small className="urgente">Se acabó lo gratis por ahora; vuelve a usarse desde las {new Date(config!.agotadoHasta!).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}.</small>}

      <label className="campo">
        <span>Clave {config?.clave && <em className="tenue-inline">(guardada, termina en …{config.clave.slice(-4)})</em>}</span>
        <input type="password" autoComplete="off" value={clave} onChange={(e) => setClave(e.target.value)} placeholder={config?.clave ? 'Escribe otra solo si quieres cambiarla' : 'Pega aquí tu clave'} />
        <small className="tenue">
          Se crea en <a className="enlace-volver" href={DONDE[id].url} target="_blank" rel="noreferrer">{new URL(DONDE[id].url).hostname}</a>.
        </small>
      </label>

      {modelos.length > 1 && (
        <label className="campo">
          <span>Modelo</span>
          <select value={modelo} onChange={(e) => setModelo(e.target.value)}>
            {modelos.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
          </select>
        </label>
      )}

      {id === 'claude' ? (
        <small className="tenue">Siempre se cuenta como de pago.</small>
      ) : (
        <label className="fila-check">
          <input type="checkbox" checked={dePago} onChange={(e) => setDePago(e.target.checked)} />
          <span>
            Mi cuenta tiene una forma de pago (tarjeta)
            <br />
            <small className="tenue">Márcalo solo si agregaste una tarjeta en {NOMBRES_PROVEEDOR[id]}. Así la app cuenta ese gasto y te avisa antes.</small>
          </span>
        </label>
      )}

      <div className="fila-botones">
        <button type="submit" className="boton-secundario">Guardar</button>
        {config?.clave && (
          <button type="button" className="boton-secundario" disabled={probando} onClick={probar}>
            {esperandoConfirmacion ? 'Confirma abajo ↓' : probando ? 'Probando…' : 'Prueba de calidad'}
          </button>
        )}
      </div>
      {avisoPago}

      {muestra && (
        <div className="pila">
          <p className="sin-margen">Estas son 3 preguntas de prueba sobre un texto corto de densidad. ¿Sirven?</p>
          {muestra.map((p, i) => (
            <div key={i} className="seccion">
              <span><strong>{i + 1}.</strong> {p.pregunta}</span>
              <span className="tenue">{p.respuesta}</span>
            </div>
          ))}
          <div className="fila-botones">
            <button type="button" className="boton-secundario" onClick={async () => { await marcarApto(id, false); setMuestra(undefined) }}>No sirven</button>
            <button type="button" className="boton-secundario" onClick={async () => { await marcarApto(id, true); setMuestra(undefined) }}>Sí, sirven</button>
          </div>
        </div>
      )}

      {config && !quitando && (
        <button type="button" className="boton-peligro-suave" onClick={() => setQuitando(true)}><Icono nombre="papelera" />Quitar este proveedor…</button>
      )}
      {config && quitando && (
        <div className="pila" role="alertdialog" aria-label="Confirmar quitar proveedor">
          <p className="sin-margen">
            Se borra de este dispositivo la clave de {NOMBRES_PROVEEDOR[id]} y su configuración. Para volver a usarlo tendrás que pegar la clave otra vez. Tus preguntas no se borran.
          </p>
          <div className="fila-botones">
            <button type="button" className="boton-secundario" onClick={() => setQuitando(false)}>Cancelar</button>
            <button type="button" className="boton-peligro" onClick={async () => { await borrarProveedor(id); setQuitando(false) }}><Icono nombre="papelera" />Sí, quitarlo</button>
          </div>
        </div>
      )}
      {aviso && <p className={aviso.tipo === 'ok' ? 'exito' : 'error'} role="status">{aviso.texto}</p>}
    </form>
  )
}

function Gasto() {
  const resumen = useLiveQuery(() => resumenGasto())
  if (!resumen) return null
  const consultas = Object.entries(resumen.consultasHoy).map(([p, n]) => `${NOMBRES_PROVEEDOR[p as IdProveedor]}: ${n}`).join(' · ')
  return (
    <div className="tarjeta pila">
      <strong>Gasto estimado</strong>
      <div className="dato"><span className="tenue">Hoy</span><span>{solesLegible(resumen.hoySoles)}</span></div>
      <div className="dato"><span className="tenue">Este mes</span><span>{solesLegible(resumen.mesSoles)}</span></div>
      <div className="dato"><span className="tenue">Consultas de hoy</span><span>{consultas || 'ninguna'}</span></div>
      <small className="tenue">
        Es una estimación con los tokens que informa cada servicio y los precios del {fechaLegible(FECHA_PRECIOS)}; la cuenta real la ves en la página de cada
        proveedor. Lo gratis cuenta como S/ 0.
      </small>
      <AjusteNumero clave="tipoCambio" etiqueta="Tipo de cambio (soles por dólar)" paso="0.01" />
      <AjusteNumero clave="topeSolesDia" etiqueta="Tope de gasto por día (soles)" paso="0.5" />
      <AjusteNumero clave="topeSolesMes" etiqueta="Tope de gasto por mes (soles)" paso="1" />
    </div>
  )
}

function AjusteNumero({ clave, etiqueta, paso }: { clave: 'tipoCambio' | 'topeSolesDia' | 'topeSolesMes'; etiqueta: string; paso: string }) {
  const guardado = useLiveQuery(() => leerAjusteGasto(clave), [clave])
  if (guardado === undefined) return null
  return <CampoNumero key={guardado} clave={clave} etiqueta={etiqueta} paso={paso} guardado={guardado} />
}

function CampoNumero({ clave, etiqueta, paso, guardado }: { clave: 'tipoCambio' | 'topeSolesDia' | 'topeSolesMes'; etiqueta: string; paso: string; guardado: number }) {
  const [texto, setTexto] = useState(String(guardado).replace('.', ','))
  const [error, setError] = useState('')
  const valor = Number(texto.replace(',', '.'))
  return (
    <form
      className="pila"
      onSubmit={async (ev) => {
        ev.preventDefault()
        try {
          await guardarAjusteGasto(clave, valor)
          setError('')
        } catch (e) {
          setError(mensajeDe(e))
        }
      }}
      noValidate
    >
      <label className="campo">
        <span>{etiqueta}</span>
        <div className="fila-agregar">
          <input inputMode="decimal" step={paso} value={texto} onChange={(e) => setTexto(e.target.value)} />
          <button type="submit" className="boton-secundario boton-corto" disabled={texto.trim() === '' || valor === guardado}>Guardar</button>
        </div>
      </label>
      {error && <p className="error">{error}</p>}
    </form>
  )
}
