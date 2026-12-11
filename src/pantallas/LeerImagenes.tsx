import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { archivoDeFuente } from '../datos/fuentes.ts'
import {
  descartarEnBlanco,
  estimarLectura,
  leerPaginasConIA,
  omitirPaginas,
  paginasPorRevisar,
  resumenLectura,
  volverARevisar,
  type EstimacionLectura,
  type ImagenALeer,
  type ResultadoLectura,
} from '../datos/lectura.ts'
import type { Fuente } from '../datos/tipos.ts'
import { imagenesDePaginas } from '../fuentes/navegador.ts'
import { LADO_IMAGEN_IA, PAGINAS_POR_TANDA } from '../ia/lectura.ts'
import { solesLegible } from '../ia/precios.ts'
import { textoDeError } from '../ia/tipos.ts'

// Páginas con poco texto (por ejemplo, diapositivas cuyo contenido es una imagen o un diagrama):
// 1) se dibujan como imagen en el dispositivo y las que están en blanco se descartan gratis;
// 2) Miky ve la lista (todas marcadas), desmarca las que no quiere y ve el costo antes de gastar;
// 3) Claude las lee de 5 en 5 y su contenido se suma al texto de la página.

type Fase =
  | { tipo: 'inicio' }
  | { tipo: 'preparando'; hechas: number; total: number }
  | { tipo: 'eligiendo'; imagenes: ImagenALeer[]; enBlanco: number }
  | { tipo: 'leyendo'; hechas: number; total: number }
  | { tipo: 'fin'; resultado: ResultadoLectura }

export default function LeerImagenes({ fuente, curso }: { fuente: Fuente; curso: string }) {
  const resumen = useLiveQuery(() => resumenLectura(fuente.id), [fuente.id])
  const [fase, setFase] = useState<Fase>({ tipo: 'inicio' })
  const [error, setError] = useState('')
  if (!resumen) return null
  const hayAlgo = resumen.porRevisar + resumen.leidas + resumen.vacias + resumen.omitidas > 0
  if (!hayAlgo) return null

  async function preparar() {
    setError('')
    try {
      const archivo = await archivoDeFuente(fuente.id)
      if (!archivo) throw new Error('Falta el archivo de este PDF. Bórralo y vuelve a subirlo.')
      const paginas = await paginasPorRevisar(fuente.id)
      setFase({ tipo: 'preparando', hechas: 0, total: paginas.length })
      const imagenes = await imagenesDePaginas(archivo, paginas.map((p) => p.numero), LADO_IMAGEN_IA, (hechas, total) => setFase({ tipo: 'preparando', hechas, total }))
      const enBlanco = imagenes.filter((i) => i.enBlanco).map((i) => i.numero)
      await descartarEnBlanco(fuente.id, enBlanco)
      const textos = new Map(paginas.map((p) => [p.numero, p.texto]))
      setFase({
        tipo: 'eligiendo',
        enBlanco: enBlanco.length,
        imagenes: imagenes.filter((i) => !i.enBlanco).map((i) => ({ numero: i.numero, datos: i.datos, ancho: i.ancho, alto: i.alto, textoPdf: textos.get(i.numero) ?? '' })),
      })
    } catch (e) {
      setError(textoDeError(e))
      setFase({ tipo: 'inicio' })
    }
  }

  return (
    <div className="tarjeta pila">
      <strong>Páginas con poco texto</strong>
      <p className="tenue sin-margen">
        Son páginas donde del PDF sale casi solo el título: su contenido suele estar en una imagen o un diagrama. Claude Haiku 5.5 puede leerlas
        (se paga, muy poco) para que la IA entienda también esas páginas.
      </p>
      <p className="sin-margen">
        Por revisar: <strong>{resumen.porRevisar}</strong> · Leídas por la IA: {resumen.leidas} · Sin contenido: {resumen.vacias} · Omitidas: {resumen.omitidas}
      </p>

      {fase.tipo === 'inicio' && resumen.porRevisar > 0 && (
        <button type="button" className="boton-secundario" onClick={preparar}>Revisar esas páginas…</button>
      )}
      {fase.tipo === 'inicio' && resumen.vacias + resumen.omitidas > 0 && (
        <button type="button" className="boton-enlace" onClick={() => volverARevisar(fuente.id)}>Volver a poner en la lista las omitidas y las sin contenido</button>
      )}
      {fase.tipo === 'preparando' && <p className="sin-margen" role="status">Preparando la imagen de la página {fase.hechas} de {fase.total}…</p>}
      {fase.tipo === 'eligiendo' && (
        <Eleccion
          fuente={fuente}
          curso={curso}
          imagenes={fase.imagenes}
          enBlanco={fase.enBlanco}
          alCancelar={() => setFase({ tipo: 'inicio' })}
          alLeer={async (marcadas, desmarcadas) => {
            setError('')
            await omitirPaginas(fuente.id, desmarcadas)
            const total = Math.ceil(marcadas.length / PAGINAS_POR_TANDA)
            setFase({ tipo: 'leyendo', hechas: 0, total })
            try {
              const resultado = await leerPaginasConIA(fuente.id, marcadas, { alAvanzar: (hechas) => setFase({ tipo: 'leyendo', hechas, total }) })
              setFase({ tipo: 'fin', resultado })
            } catch (e) {
              setError(textoDeError(e))
              setFase({ tipo: 'inicio' })
            }
          }}
        />
      )}
      {fase.tipo === 'leyendo' && (
        <p className="sin-margen" role="status">Claude está leyendo: consulta {Math.min(fase.hechas + 1, fase.total)} de {fase.total}…</p>
      )}
      {fase.tipo === 'fin' && <Fin resultado={fase.resultado} alCerrar={() => setFase({ tipo: 'inicio' })} />}
      {error && <p className="error" role="status">{error}</p>}
    </div>
  )
}

function Eleccion({
  fuente,
  curso,
  imagenes,
  enBlanco,
  alCancelar,
  alLeer,
}: {
  fuente: Fuente
  curso: string
  imagenes: ImagenALeer[]
  enBlanco: number
  alCancelar: () => void
  alLeer: (marcadas: ImagenALeer[], desmarcadas: number[]) => void
}) {
  const [quitadas, setQuitadas] = useState<Set<number>>(new Set())
  const [estimacion, setEstimacion] = useState<EstimacionLectura>()
  const [error, setError] = useState('')
  const marcadas = useMemo(() => imagenes.filter((i) => !quitadas.has(i.numero)), [imagenes, quitadas])

  // Miniaturas: se crean una vez y se liberan al salir.
  const urls = useMemo(() => new Map(imagenes.map((i) => [i.numero, URL.createObjectURL(i.datos)])), [imagenes])
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls])

  useEffect(() => {
    let vigente = true
    if (marcadas.length === 0) return
    estimarLectura(marcadas, { curso, fuente: fuente.nombre })
      .then((e) => vigente && (setEstimacion(e), setError('')))
      .catch((e) => vigente && setError(textoDeError(e)))
    return () => {
      vigente = false
    }
  }, [marcadas, curso, fuente.nombre])

  const alternar = (n: number) =>
    setQuitadas((s) => {
      const nuevo = new Set(s)
      if (nuevo.has(n)) nuevo.delete(n)
      else nuevo.add(n)
      return nuevo
    })

  const e = marcadas.length > 0 ? estimacion : undefined
  const noAlcanza = e && e.tandasQueEntran < e.tandas

  return (
    <div className="pila">
      {enBlanco > 0 && <p className="tenue sin-margen">{enBlanco} {enBlanco === 1 ? 'página estaba en blanco y se descartó' : 'páginas estaban en blanco y se descartaron'} (sin gastar).</p>}
      {imagenes.length === 0 ? (
        <p className="sin-margen">No quedó ninguna página para leer.</p>
      ) : (
        <>
          <p className="sin-margen">Desmarca las que no quieras que se lean (por ejemplo, portadas). Las desmarcadas se quedan solo con su texto del PDF.</p>
          <div className="fila-botones">
            <button type="button" className="boton-secundario" onClick={() => setQuitadas(new Set())}>Marcar todas</button>
            <button type="button" className="boton-secundario" onClick={() => setQuitadas(new Set(imagenes.map((i) => i.numero)))}>Desmarcar todas</button>
          </div>
          <div className="rejilla-paginas">
            {imagenes.map((i) => (
              <label key={i.numero} className={`miniatura${quitadas.has(i.numero) ? ' desmarcada' : ''}`}>
                <img src={urls.get(i.numero)} alt={`Página ${i.numero}`} loading="lazy" />
                <span>
                  <input type="checkbox" checked={!quitadas.has(i.numero)} onChange={() => alternar(i.numero)} /> p. {i.numero}
                </span>
              </label>
            ))}
          </div>
        </>
      )}

      {marcadas.length > 0 && e && (
        <div className="seccion">
          <span>
            {e.paginas} {e.paginas === 1 ? 'página' : 'páginas'} en {e.tandas} {e.tandas === 1 ? 'consulta' : 'consultas'}. Costo estimado: <strong>{solesLegible(e.estimadoSoles)}</strong> (como máximo{' '}
            {solesLegible(e.maximoSoles)}).
          </span>
          <span className="tenue">
            Hoy llevas {solesLegible(e.gasto.hoySoles)} de tu tope de {solesLegible(e.gasto.topeDiaSoles)}; este mes, {solesLegible(e.gasto.mesSoles)} de{' '}
            {solesLegible(e.gasto.topeMesSoles)}.
          </span>
          {noAlcanza && (
            <span className="urgente">
              {e.tandasQueEntran === 0
                ? 'Con tus topes de gasto no alcanza para ninguna consulta. Puedes subirlos en Ajustes o intentarlo otro día.'
                : `Con tus topes alcanza para unas ${e.tandasQueEntran} de ${e.tandas} consultas: se leerá lo que entre y el resto quedará en la lista para otro día.`}
            </span>
          )}
        </div>
      )}
      {error && (
        <p className="error">
          {error} {/clave de Claude/.test(error) && <Link to="/ajustes" className="enlace-volver">Ir a Ajustes</Link>}
        </p>
      )}

      <div className="fila-botones">
        <button type="button" className="boton-secundario" onClick={alCancelar}>Cancelar</button>
        <button
          type="button"
          className="boton-principal"
          disabled={!e || marcadas.length === 0 || e.tandasQueEntran === 0}
          onClick={() => alLeer(marcadas, [...quitadas])}
        >
          {e ? `Leer ${marcadas.length} con Claude (máx. ${solesLegible(e.maximoSoles)})` : 'Calculando el costo…'}
        </button>
      </div>
    </div>
  )
}

function Fin({ resultado: r, alCerrar }: { resultado: ResultadoLectura; alCerrar: () => void }) {
  return (
    <div className="pila">
      <p className={r.error ? 'sin-margen' : 'exito'} role="status">
        Se leyeron {r.leidas} {r.leidas === 1 ? 'página' : 'páginas'}
        {r.vacias > 0 && ` y ${r.vacias} no ${r.vacias === 1 ? 'tenía' : 'tenían'} contenido de estudio (se descartan)`}. Costó {solesLegible(r.costoSoles)}.
        {r.sinRespuesta > 0 && ` ${r.sinRespuesta} ${r.sinRespuesta === 1 ? 'página quedó' : 'páginas quedaron'} sin leer y siguen en la lista.`}
      </p>
      {r.error && <p className="error">Se detuvo por este motivo: {r.error}</p>}
      <p className="tenue sin-margen">Lo leído aparece en “Páginas escaneadas”, al tocar cada página, marcado como “Contenido leído de la imagen”.</p>
      <button type="button" className="boton-secundario" onClick={alCerrar}>Listo</button>
    </div>
  )
}
