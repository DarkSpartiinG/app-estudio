import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { moverTemaA } from '../datos/temario.ts'
import type { Tema } from '../datos/tipos.ts'
import { MasInfo } from '../piezas/Piezas.tsx'
import { conMovido, corrimiento, posicionDestino } from '../piezas/arrastre.ts'
import MenuTema from './MenuTema.tsx'

// Ordenar, renombrar y eliminar temas. Cada gesto tiene su zona, para que no se confundan:
//   ≡                     arrastra el tema (se guarda al soltar)
//   mantener presionado   abre el menú (también ⋮ y, en la laptop, el clic derecho)
// Aquí los temas no son enlaces: si lo fueran, al mantenerlos presionados Chrome mostraría su propio menú.

const MS_PRESIONADO = 500
const PIXELES_DE_TEMBLOR = 10 // si el dedo se mueve más que esto, está bajando la lista
const BORDE_PARA_BAJAR = 90 // cerca del borde de la pantalla, la lista baja o sube sola

type Arrastre = { id: string; desde: number; hasta: number; dy: number; alto: number }

export default function OrganizarTemas({ temas, preguntas }: { temas: Tema[]; preguntas: Map<string, number> }) {
  const [menu, setMenu] = useState<string>()
  const [error, setError] = useState('')
  // Orden recién soltado, hasta que lo guardado llegue a la lista (así no "salta" al soltar).
  const [soltado, setSoltado] = useState<{ base: Tema[]; lista: Tema[] }>()
  const lista = soltado?.base === temas ? soltado.lista : temas
  const elegido = temas.find((t) => t.id === menu)

  const { arrastre, marco, agarrar } = useArrastre(lista, async (desde, hasta) => {
    setError('')
    setSoltado({ base: temas, lista: conMovido(lista, desde, hasta) })
    try {
      await moverTemaA(lista[desde].id, hasta)
    } catch (e) {
      setSoltado(undefined)
      setError(e instanceof Error ? e.message : 'No se pudo guardar el orden.')
    }
  })

  return (
    <>
      <p className="tenue sin-margen">Arrastra desde ≡ para ordenar. Toca ⋮ para ver más opciones.</p>
      <MasInfo>Con ⋮, o manteniendo presionado un tema, puedes renombrarlo, moverlo o eliminarlo.</MasInfo>
      <ol ref={marco} className={`tarjeta lista-temas lista-organizar${arrastre ? ' arrastrando' : ''}`}>
        {lista.map((tema, i) => {
          const n = preguntas.get(tema.id) ?? 0
          const activo = arrastre?.id === tema.id
          const y = !arrastre ? 0 : activo ? arrastre.dy : corrimiento(i, arrastre.desde, arrastre.hasta, arrastre.alto)
          return (
            <li key={tema.id} className={activo ? 'arrastrado' : undefined} style={arrastre ? { transform: `translateY(${y}px)` } : undefined}>
              <button type="button" className="agarre" tabIndex={-1} aria-hidden="true" onPointerDown={(e) => agarrar(e, i)}>≡</button>
              <FilaPresionable alPresionar={() => setMenu(tema.id)}>
                <strong>{i + 1}. {tema.nombre}</strong>
                <span className="tenue">{n === 0 ? 'Sin preguntas' : n === 1 ? '1 pregunta' : `${n} preguntas`}</span>
              </FilaPresionable>
              <button type="button" className="boton-menu" aria-label={`Opciones de ${tema.nombre}`} onClick={() => setMenu(tema.id)}>⋮</button>
            </li>
          )
        })}
      </ol>
      {error && <p className="error" role="alert">{error}</p>}
      {elegido && <MenuTema key={elegido.id} tema={elegido} temas={temas} alCerrar={() => setMenu(undefined)} />}
    </>
  )
}

function FilaPresionable({ alPresionar, children }: { alPresionar: () => void; children: React.ReactNode }) {
  const espera = useRef<{ reloj: ReturnType<typeof setTimeout>; x: number; y: number }>(undefined)
  const soltar = () => {
    clearTimeout(espera.current?.reloj)
    espera.current = undefined
  }
  useEffect(() => soltar, [])
  return (
    <div
      className="fila-organizar"
      onPointerDown={(e) => {
        soltar()
        if (e.button !== 0 || !e.isPrimary) return
        const abrir = () => {
          espera.current = undefined
          navigator.vibrate?.(15)
          alPresionar()
        }
        espera.current = { reloj: setTimeout(abrir, MS_PRESIONADO), x: e.clientX, y: e.clientY }
      }}
      onPointerMove={(e) => {
        const ini = espera.current
        if (ini && Math.hypot(e.clientX - ini.x, e.clientY - ini.y) > PIXELES_DE_TEMBLOR) soltar()
      }}
      onPointerUp={soltar}
      onPointerCancel={soltar}
      onPointerLeave={soltar}
      onContextMenu={(e) => {
        // Mantener presionado en Android y clic derecho en la laptop: se usa nuestro menú, no el del navegador.
        e.preventDefault()
        soltar()
        alPresionar()
      }}
    >
      {children}
    </div>
  )
}

function useArrastre(lista: Tema[], alSoltar: (desde: number, hasta: number) => void) {
  const marco = useRef<HTMLOListElement>(null)
  const [arrastre, setArrastre] = useState<Arrastre>()
  const terminar = useRef<() => void>(undefined)
  useEffect(() => () => terminar.current?.(), []) // si se sale de la pantalla a mitad del gesto

  function agarrar(ev: PointerEvent<HTMLButtonElement>, desde: number) {
    if (ev.button !== 0 || !ev.isPrimary || terminar.current || !marco.current) return
    ev.preventDefault()
    const boton = ev.currentTarget
    const alturas = [...marco.current.children].map((li) => li.getBoundingClientRect().height)
    const total = alturas.reduce((a, b) => a + b, 0)
    const antes = alturas.slice(0, desde).reduce((a, b) => a + b, 0)
    const inicio = ev.clientY + window.scrollY
    let dedo = ev.clientY
    let hasta = desde
    let cuadro = 0
    let movido = false // recién al mover el dedo la lista puede bajar sola

    const actualizar = () => {
      // No se sale de la lista: ni por encima del primero ni por debajo del último.
      const dy = Math.max(-antes, Math.min(total - antes - alturas[desde], dedo + window.scrollY - inicio))
      hasta = posicionDestino(alturas, desde, dy)
      setArrastre({ id: lista[desde].id, desde, hasta, dy, alto: alturas[desde] })
    }
    const bajarSola = () => {
      const faltaAbajo = window.innerHeight - BORDE_PARA_BAJAR - dedo
      const faltaArriba = dedo - BORDE_PARA_BAJAR
      const paso = !movido ? 0 : faltaAbajo < 0 ? Math.min(14, -faltaAbajo / 5) : faltaArriba < 0 ? Math.max(-14, faltaArriba / 5) : 0
      if (paso !== 0) {
        const scroll = window.scrollY
        window.scrollBy(0, paso)
        if (window.scrollY !== scroll) actualizar()
      }
      cuadro = requestAnimationFrame(bajarSola)
    }
    const mover = (e: globalThis.PointerEvent) => {
      if (e.pointerId !== ev.pointerId) return
      dedo = e.clientY
      movido ||= Math.abs(dedo - ev.clientY) > PIXELES_DE_TEMBLOR
      actualizar()
    }
    const fin = (guardar: boolean) => {
      cancelAnimationFrame(cuadro)
      boton.removeEventListener('pointermove', mover)
      boton.removeEventListener('pointerup', soltar)
      boton.removeEventListener('pointercancel', cancelar)
      terminar.current = undefined
      setArrastre(undefined)
      if (guardar && hasta !== desde) alSoltar(desde, hasta)
    }
    const soltar = () => fin(true)
    const cancelar = () => fin(false) // una llamada, otro dedo...: no se cambia nada

    boton.setPointerCapture(ev.pointerId)
    boton.addEventListener('pointermove', mover)
    boton.addEventListener('pointerup', soltar)
    boton.addEventListener('pointercancel', cancelar)
    terminar.current = cancelar
    cuadro = requestAnimationFrame(bajarSola)
    actualizar()
  }

  return { arrastre, marco, agarrar }
}
