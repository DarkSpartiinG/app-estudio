import { useEffect, useRef, useState } from 'react'
import type { PedidoDePago } from '../datos/ia.ts'
import { infoModelo, solesLegible } from '../ia/precios.ts'
import { NOMBRES_PROVEEDOR } from '../ia/tipos.ts'

// Aviso antes de gastar dinero real (decisión 3 del hito 5). Aparece antes de la primera
// consulta pagada de cada día. Es un aviso dentro de la página, no una ventana del navegador.
export function useConfirmarPago() {
  const [pedido, setPedido] = useState<PedidoDePago>()
  const responder = useRef<(si: boolean) => void>(undefined)

  const confirmarPago = (p: PedidoDePago) =>
    new Promise<boolean>((resolver) => {
      responder.current = (si) => {
        setPedido(undefined)
        resolver(si)
      }
      setPedido(p)
    })

  // Al aparecer, se lleva a la vista: si queda fuera de la pantalla, la consulta espera sin que se note.
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (pedido) caja.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [pedido])

  const aviso = pedido ? (
    <div ref={caja} className="tarjeta sugerencia pila" role="alertdialog" aria-label="Confirmar gasto">
      <strong>Esto cuesta dinero real</strong>
      <p className="sin-margen">
        {pedido.elegido ? 'Vas a usar' : 'No queda IA gratis disponible. Para seguir hay que usar'} <strong>{NOMBRES_PROVEEDOR[pedido.proveedor]}</strong> ({infoModelo(pedido.modelo)?.nombre ?? pedido.modelo}), que se paga.
      </p>
      <p className="sin-margen">
        Esta consulta costaría como máximo <strong>{solesLegible(pedido.costoEstimadoSoles)}</strong>. Hoy llevas {solesLegible(pedido.hoySoles)} de tu tope de {solesLegible(pedido.topeDiaSoles)}.
        Si aceptas, no te volveré a preguntar hasta mañana (pero siempre se respeta el tope).
      </p>
      <div className="fila-botones">
        <button type="button" className="boton-secundario" onClick={() => responder.current?.(false)}>No, esperar a mañana</button>
        <button type="button" className="boton-principal" onClick={() => responder.current?.(true)}>Sí, usar la de pago</button>
      </div>
    </div>
  ) : null

  return { confirmarPago, aviso, esperandoConfirmacion: pedido !== undefined }
}
