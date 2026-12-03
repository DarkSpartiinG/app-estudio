import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { aprobarIndice, descartarPropuesta, estimarIndice, pedirIndice, type EstimacionIndice } from '../datos/indice.ts'
import { volverADivisionDelPdf } from '../datos/fuentes.ts'
import type { Fuente, PropuestaIndice, Rango } from '../datos/tipos.ts'
import { leerPdfEnNavegador } from '../fuentes/navegador.ts'
import { PAGINAS_MAXIMAS_INDICE, paginasDeRangos, paginasSinTema, rangosATexto, rangosDePaginas, textoARangos } from '../ia/indice.ts'
import { solesLegible } from '../ia/precios.ts'
import { textoDeError } from '../ia/tipos.ts'

// Índice de temas por IA (hito 5b, parte 2): costo antes de gastar → Claude propone temas con sus
// páginas → Miky corrige nombres y páginas, desmarca lo que no quiere y aprueba. Solo entonces se crean.

export default function IndiceIA({ fuente }: { fuente: Fuente }) {
  const [aviso, setAviso] = useState('')
  if (fuente.paginas > PAGINAS_MAXIMAS_INDICE) return null
  if (fuente.propuestaIndice) return <Revision fuente={fuente} propuesta={fuente.propuestaIndice} alAprobar={setAviso} />
  return <Pedir fuente={fuente} aviso={aviso} />
}

type Fase = { tipo: 'inicio' } | { tipo: 'calculando' } | { tipo: 'confirmar'; e: EstimacionIndice } | { tipo: 'pidiendo' }

function Pedir({ fuente, aviso }: { fuente: Fuente; aviso: string }) {
  const [fase, setFase] = useState<Fase>({ tipo: 'inicio' })
  const [error, setError] = useState('')
  const yaTiene = fuente.metodo === 'ia'

  async function calcular() {
    setError('')
    setFase({ tipo: 'calculando' })
    try {
      setFase({ tipo: 'confirmar', e: await estimarIndice(fuente.id) })
    } catch (e) {
      setError(textoDeError(e))
      setFase({ tipo: 'inicio' })
    }
  }

  async function pedir() {
    setError('')
    setFase({ tipo: 'pidiendo' })
    try {
      await pedirIndice(fuente.id) // al guardarse la propuesta, esta tarjeta pasa a la revisión
    } catch (e) {
      setError(textoDeError(e))
      setFase({ tipo: 'inicio' })
    }
  }

  return (
    <div className="tarjeta pila">
      <strong>Índice de temas con IA</strong>
      {aviso && <p className="exito" role="status">{aviso}</p>}
      <p className="tenue sin-margen">
        {yaTiene
          ? 'Este PDF ya está organizado con el índice que aprobaste. Puedes pedir otro si quieres rehacerlo.'
          : 'Claude lee todo el documento (con lo leído de las imágenes) y propone temas con sus páginas. Tú lo revisas y lo apruebas antes de que se cree nada.'}
      </p>

      {fase.tipo === 'inicio' && (
        <button type="button" className="boton-secundario" onClick={calcular}>
          {yaTiene ? 'Volver a proponer el índice…' : 'Proponer un índice de temas…'}
        </button>
      )}
      {fase.tipo === 'inicio' && yaTiene && <VolverAlPdf fuente={fuente} />}
      {fase.tipo === 'calculando' && <p className="sin-margen" role="status">Calculando el costo…</p>}
      {fase.tipo === 'confirmar' && <Costo e={fase.e} alCancelar={() => setFase({ tipo: 'inicio' })} alPedir={pedir} />}
      {fase.tipo === 'pidiendo' && (
        <p className="sin-margen" role="status">Claude está leyendo el documento y armando el índice… puede tardar hasta un minuto.</p>
      )}
      {error && (
        <p className="error" role="status">
          {error} {/clave de Claude/.test(error) && <Link to="/ajustes" className="enlace-volver">Ir a Ajustes</Link>}
        </p>
      )}
    </div>
  )
}

// Deshace el índice por IA: el PDF vuelve a dividirse como al subirlo. Gratis (se hace en el celular).
function VolverAlPdf({ fuente }: { fuente: Fuente }) {
  const [abierto, setAbierto] = useState(false)
  const [progreso, setProgreso] = useState<string>()
  const [error, setError] = useState('')
  if (!abierto) return <button type="button" className="boton-enlace" onClick={() => setAbierto(true)}>Volver a la división del PDF…</button>
  return (
    <div className="seccion">
      <span>
        Las carpetas vuelven a ser las partes del PDF (sus capítulos, o bloques de 10 páginas), sin tema asignado. Se conserva lo que Claude leyó de las
        imágenes. Los temas que creó el índice y sus preguntas no se borran.
      </span>
      {error && <span className="error">{error}</span>}
      <div className="fila-botones">
        <button type="button" className="boton-secundario" disabled={progreso !== undefined} onClick={() => setAbierto(false)}>Cancelar</button>
        <button
          type="button"
          className="boton-secundario"
          disabled={progreso !== undefined}
          onClick={async () => {
            setError('')
            setProgreso('Dividiendo…')
            try {
              await volverADivisionDelPdf(fuente.id, leerPdfEnNavegador, (h, t) => h % 10 === 0 && setProgreso(`Leyendo página ${h} de ${t}…`))
            } catch (e) {
              setError(textoDeError(e))
              setProgreso(undefined)
            }
          }}
        >
          {progreso ?? 'Sí, volver a la división del PDF'}
        </button>
      </div>
    </div>
  )
}

function Costo({ e, alCancelar, alPedir }: { e: EstimacionIndice; alCancelar: () => void; alPedir: () => void }) {
  return (
    <div className="pila">
      <div className="seccion">
        <span>
          {e.paginas} páginas (unos {Math.max(1, Math.round(e.tokensEntrada / 1000))} mil tokens) en 1 consulta. Costo estimado:{' '}
          <strong>{solesLegible(e.estimadoSoles)}</strong> (como máximo {solesLegible(e.maximoSoles)}).
        </span>
        <span className="tenue">
          Hoy llevas {solesLegible(e.gasto.hoySoles)} de tu tope de {solesLegible(e.gasto.topeDiaSoles)}; este mes, {solesLegible(e.gasto.mesSoles)} de{' '}
          {solesLegible(e.gasto.topeMesSoles)}.
        </span>
        {!e.alcanza && <span className="urgente">Con tus topes de gasto no alcanza para esta consulta. Puedes subirlos en Ajustes o intentarlo otro día.</span>}
      </div>
      {e.porRevisar > 0 && (
        <p className="urgente sin-margen">
          Todavía {e.porRevisar === 1 ? 'hay 1 página' : `hay ${e.porRevisar} páginas`} con poco texto sin leer. Conviene leerlas primero (en "Páginas con poco
          texto", arriba) para que la IA entienda también esas diapositivas.
        </p>
      )}
      <div className="fila-botones">
        <button type="button" className="boton-secundario" onClick={alCancelar}>Cancelar</button>
        <button type="button" className="boton-peligro" disabled={!e.alcanza} onClick={alPedir}>
          Pedir el índice a Claude (máx. {solesLegible(e.maximoSoles)})
        </button>
      </div>
    </div>
  )
}

type Fila = { marcado: boolean; nombre: string; paginas: string; resumen: string }

function Revision({ fuente, propuesta, alAprobar }: { fuente: Fuente; propuesta: PropuestaIndice; alAprobar: (aviso: string) => void }) {
  const [filas, setFilas] = useState<Fila[]>(() => propuesta.temas.map((t) => ({ marcado: true, nombre: t.nombre, paginas: rangosATexto(t.rangos), resumen: t.resumen })))
  // Temas previos sugeridos por la IA: vienen desmarcados (Miky decide si los quiere).
  const [sugeridos, setSugeridos] = useState(() => (propuesta.sugeridos ?? []).map((x) => ({ ...x, marcado: false })))
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [descartando, setDescartando] = useState(false)

  // Cada fila con sus páginas ya leídas (o el error de lo que escribió Miky).
  const leidas = useMemo(
    () =>
      filas.map((f) => {
        try {
          return { rangos: textoARangos(f.paginas, fuente.paginas), error: '' }
        } catch (e) {
          return { rangos: [] as Rango[], error: textoDeError(e) }
        }
      }),
    [filas, fuente.paginas],
  )
  const marcadas = filas.map((f, i) => ({ ...f, ...leidas[i] })).filter((f) => f.marcado)
  const sinTema = paginasSinTema(marcadas, propuesta.sinContenido, fuente.paginas)
  const sugeridosMarcados = sugeridos.filter((x) => x.marcado)
  const hayErrores = marcadas.some((f) => f.error || !f.nombre.trim()) || sugeridosMarcados.some((x) => !x.nombre.trim())

  const cambiar = (i: number, cambio: Partial<Fila>) => setFilas((l) => l.map((f, j) => (j === i ? { ...f, ...cambio } : f)))

  async function aprobar() {
    setError('')
    setOcupado(true)
    try {
      const r = await aprobarIndice(
        fuente.id,
        marcadas.map((f) => ({ nombre: f.nombre, rangos: f.rangos, resumen: f.resumen })),
        propuesta.resumen,
        sugeridosMarcados.map(({ nombre, motivo, antesDe }) => ({ nombre, motivo, antesDe })),
      )
      const partes = [r.creados > 0 && `se ${r.creados === 1 ? 'creó 1 tema' : `crearon ${r.creados} temas`}`, r.reutilizados > 0 && `${r.reutilizados} ya ${r.reutilizados === 1 ? 'existía' : 'existían'} y se ${r.reutilizados === 1 ? 'usó' : 'usaron'}`, r.sugeridos > 0 && `${r.sugeridos === 1 ? 'se agregó 1 tema sugerido' : `se agregaron ${r.sugeridos} temas sugeridos`} por la IA (sin páginas)`].filter(Boolean)
      alAprobar(`Índice aprobado: ${partes.join(' y ')}. Abajo están las carpetas de cada tema.`)
    } catch (e) {
      setError(textoDeError(e))
      setOcupado(false)
    }
  }

  return (
    <div className="tarjeta pila">
      <strong>Índice propuesto por la IA</strong>
      <p className="tenue sin-margen">
        Costó {solesLegible(propuesta.costoSoles)}. Revisa los nombres y las páginas (por ejemplo: 3-10, 15) y desmarca los temas que no quieras. No se crea nada
        hasta que lo apruebes.
      </p>
      {propuesta.resumen && (
        <details className="vista-texto">
          <summary>Resumen del documento</summary>
          <pre>{propuesta.resumen}</pre>
        </details>
      )}

      {filas.map((f, i) => {
        const l = leidas[i]
        const n = paginasDeRangos(l.rangos).length
        return (
          <div key={i} className={`seccion${f.marcado ? '' : ' desmarcada'}`}>
            <label className="fila-check sin-margen">
              <input type="checkbox" checked={f.marcado} onChange={() => cambiar(i, { marcado: !f.marcado })} />
              <span className="tenue">Tema {i + 1}{f.marcado ? '' : ' (no se creará)'}</span>
            </label>
            <input aria-label={`Nombre del tema ${i + 1}`} value={f.nombre} disabled={!f.marcado} onChange={(e) => cambiar(i, { nombre: e.target.value })} />
            <label className="selector-tema">
              <span className="tenue">Páginas:</span>
              <input
                aria-label={`Páginas del tema ${i + 1}`}
                value={f.paginas}
                disabled={!f.marcado}
                inputMode="text"
                onChange={(e) => cambiar(i, { paginas: e.target.value })}
                style={{ flex: '1 1 140px', width: 'auto' }}
              />
              {!l.error && <span className="tenue">{n === 1 ? '1 página' : `${n} páginas`}</span>}
            </label>
            {f.marcado && l.error && <span className="error">{l.error}</span>}
            {f.marcado && !f.nombre.trim() && <span className="error">Escribe el nombre del tema.</span>}
            {f.resumen && <span className="tenue">{f.resumen}</span>}
          </div>
        )
      })}

      {sugeridos.length > 0 && (
        <div className="pila sugerencias-ia">
          <span className="etiqueta-ia">💡 Sugerencia de IA · sin páginas en tus fuentes</span>
          <p className="tenue sin-margen">
            Conocimientos previos que tus diapositivas dan por sabidos. Si marcas uno, se crea como tema vacío, marcado "sugerido por IA". Sus preguntas
            saldrían solo del conocimiento de la IA, así que se piden aparte y con aviso.
          </p>
          {sugeridos.map((x, i) => (
            <div key={i} className={`seccion${x.marcado ? '' : ' desmarcada'}`}>
              <label className="fila-check sin-margen">
                <input type="checkbox" checked={x.marcado} onChange={() => setSugeridos((l) => l.map((y, j) => (j === i ? { ...y, marcado: !y.marcado } : y)))} />
                <span className="tenue">{x.marcado ? 'Se creará (vacío)' : 'No se creará'}</span>
              </label>
              <input
                aria-label={`Nombre del tema sugerido ${i + 1}`}
                value={x.nombre}
                disabled={!x.marcado}
                onChange={(e) => setSugeridos((l) => l.map((y, j) => (j === i ? { ...y, nombre: e.target.value } : y)))}
              />
              <span className="tenue">Antes de: "{x.antesDe}"</span>
              {x.motivo && <span className="tenue">Por qué: {x.motivo}</span>}
            </div>
          ))}
        </div>
      )}

      {propuesta.sinContenido.length > 0 && (
        <p className="tenue sin-margen">Sin contenido de estudio (no se usan): {listaDePaginas(propuesta.sinContenido)}.</p>
      )}
      {sinTema.length > 0 && (
        <p className="urgente sin-margen">
          Sin tema: {listaDePaginas(sinTema)}. Esas páginas no se usarán para crear preguntas; si deben usarse, agrégalas a un tema.
        </p>
      )}
      <p className="tenue sin-margen">
        Al aprobar, este PDF se organiza con estos temas en lugar de su división actual. Si en el curso ya hay un tema con el mismo nombre, se usa ese. Tus
        preguntas no se tocan.
      </p>
      {error && <p className="error" role="status">{error}</p>}

      {descartando ? (
        <div className="fila-botones">
          <button type="button" className="boton-secundario" onClick={() => setDescartando(false)}>No</button>
          <button type="button" className="boton-peligro" onClick={() => descartarPropuesta(fuente.id)}>Sí, descartar (se pierde lo pagado)</button>
        </div>
      ) : (
        <div className="fila-botones">
          <button type="button" className="boton-peligro-suave" onClick={() => setDescartando(true)}>Descartar</button>
          <button type="button" className="boton-secundario" disabled={ocupado || hayErrores || marcadas.length === 0} onClick={aprobar}>
            {ocupado
              ? 'Creando…'
              : `Aprobar y crear ${marcadas.length} ${marcadas.length === 1 ? 'tema' : 'temas'}${sugeridosMarcados.length ? ` (+${sugeridosMarcados.length} sugerido${sugeridosMarcados.length === 1 ? '' : 's'})` : ''}`}
          </button>
        </div>
      )}
    </div>
  )
}

const listaDePaginas = (numeros: number[]) => {
  const r = rangosDePaginas(numeros)
  return `${numeros.length === 1 ? 'p.' : 'pp.'} ${rangosATexto(r).replace(/-/g, '–')}`
}
