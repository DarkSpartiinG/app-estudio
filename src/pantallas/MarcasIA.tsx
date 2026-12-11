import type { Tarjeta } from '../datos/tipos.ts'
import { Icono } from '../piezas/Icono.tsx'
import { segmentosIA, tieneAgregadoIA } from '../ia/marcas.ts'

// Cómo se ve lo que añadió la IA y no está en las fuentes de Miky (hito 5b). Se ve al revisar y
// también al repasar (decisión de Miky): así siempre sabe qué no viene de sus fuentes.

// Texto con lo añadido por la IA resaltado (fondo ámbar y la etiqueta "IA").
export function TextoConMarcas({ texto }: { texto: string }) {
  return (
    <>
      {segmentosIA(texto).map((s, i) =>
        s.ia ? (
          <mark key={i} className="marca-ia" title="Añadido por IA: no está en tus fuentes">
            <span className="marca-ia-etiqueta">IA</span>
            {s.texto}
          </mark>
        ) : (
          <span key={i}>{s.texto}</span>
        ),
      )}
    </>
  )
}

// Etiqueta de la pregunta. "completo" (al revisar) muestra además qué añadió y los números dudosos.
export function AvisoIA({ tarjeta, completo }: { tarjeta: Pick<Tarjeta, 'pregunta' | 'respuesta' | 'agregadoIA'>; completo?: boolean }) {
  if (!tieneAgregadoIA(tarjeta)) return null
  const a = tarjeta.agregadoIA
  return (
    <div className="pila aviso-ia">
      <span className="etiqueta-ia">
        {a?.sinFuentes ? 'Tema sugerido por IA · nada de esto está en tus fuentes' : 'Añadido por IA · no está en tus fuentes'}
      </span>
      {completo && a && a.notas.length > 0 && (
        <span className="tenue">
          Lo que añadió: {a.notas.join(' · ')}
        </span>
      )}
      {a && a.datos.length > 0 && (
        <span className="dato-fuera">
          <Icono nombre="alerta" /> {a.datos.length === 1 ? 'Número que no aparece' : 'Números que no aparecen'} en tus fuentes (puede ser un cálculo de la IA): {a.datos.join(' · ')}
        </span>
      )}
    </div>
  )
}
