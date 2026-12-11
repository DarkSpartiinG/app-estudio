import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { aprobarIndice, descartarPropuesta, estimarIndice, pedirIndice, type EstimacionIndice } from '../datos/indice.ts'
import type { Fuente, PropuestaIndice, Rango } from '../datos/tipos.ts'
import { PAGINAS_MAXIMAS_INDICE, paginasDeRangos, paginasSinTema, rangosATexto, rangosDePaginas, textoARangos } from '../ia/indice.ts'
import { solesLegible } from '../ia/precios.ts'
import { textoDeError } from '../ia/tipos.ts'
import { Icono } from '../piezas/Icono.tsx'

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
          ? 'Ya aprobaste el índice de este PDF: sus temas están en el curso. Puedes pedir otro si quieres rehacerlo.'
          : 'Claude lee todo el documento (con lo leído de las imágenes) y propone temas con sus páginas. Tú lo revisas y lo apruebas antes de que se cree nada.'}
      </p>

      {fase.tipo === 'inicio' && (
        <button type="button" className="boton-secundario" onClick={calcular}>
          {yaTiene ? 'Volver a proponer el índice…' : 'Proponer un índice de temas…'}
        </button>
      )}
      {fase.tipo === 'inicio' && yaTiene && <Link to={`/cursos/${fuente.cursoId}`} className="enlace-volver">Ver los temas del curso</Link>}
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
        <button type="button" className="boton-principal" disabled={!e.alcanza} onClick={alPedir}>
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
      alAprobar(`Índice aprobado: ${partes.join(' y ')}. Están en la lista de temas del curso.`)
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

      <p className="tenue sin-margen">Toca un tema para ver su resumen y corregirlo.</p>
      {filas.map((f, i) => {
        const l = leidas[i]
        const n = paginasDeRangos(l.rangos).length
        const problema = !f.marcado ? '' : l.error || (f.nombre.trim() ? '' : 'Escribe el nombre del tema.')
        return (
          <FilaPlegada
            key={i}
            marcado={f.marcado}
            alMarcar={() => cambiar(i, { marcado: !f.marcado })}
            nombre={f.nombre.trim() || `Tema ${i + 1}`}
            detalle={!f.marcado ? 'No se creará' : l.error ? f.paginas : `${n === 1 ? 'p.' : 'pp.'} ${rangosATexto(l.rangos).replace(/-/g, '–')} · ${n === 1 ? '1 página' : `${n} páginas`}`}
            problema={problema}
          >
            <label className="campo">
              <span>Nombre</span>
              <input value={f.nombre} disabled={!f.marcado} onChange={(e) => cambiar(i, { nombre: e.target.value })} />
            </label>
            <label className="campo">
              <span>Páginas</span>
              <input value={f.paginas} disabled={!f.marcado} inputMode="text" placeholder="3-10, 15" onChange={(e) => cambiar(i, { paginas: e.target.value })} />
            </label>
            {f.resumen && <span className="tenue">{f.resumen}</span>}
          </FilaPlegada>
        )
      })}

      {sugeridos.length > 0 && (
        <div className="pila sugerencias-ia">
          <span className="etiqueta-ia">Sugerencia de IA · sin páginas en tus fuentes</span>
          <p className="tenue sin-margen">
            Conocimientos previos que tus diapositivas dan por sabidos. Si marcas uno, se crea como tema vacío, marcado "sugerido por IA". Sus preguntas
            saldrían solo del conocimiento de la IA, así que se piden aparte y con aviso.
          </p>
          {sugeridos.map((x, i) => (
            <FilaPlegada
              key={i}
              marcado={x.marcado}
              alMarcar={() => setSugeridos((l) => l.map((y, j) => (j === i ? { ...y, marcado: !y.marcado } : y)))}
              nombre={x.nombre.trim() || `Sugerencia ${i + 1}`}
              detalle={x.marcado ? 'Se creará (vacío)' : 'No se creará'}
              problema={x.marcado && !x.nombre.trim() ? 'Escribe el nombre del tema.' : ''}
            >
              <label className="campo">
                <span>Nombre</span>
                <input value={x.nombre} disabled={!x.marcado} onChange={(e) => setSugeridos((l) => l.map((y, j) => (j === i ? { ...y, nombre: e.target.value } : y)))} />
              </label>
              <span className="tenue">Antes de: "{x.antesDe}"</span>
              {x.motivo && <span className="tenue">Por qué: {x.motivo}</span>}
            </FilaPlegada>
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
        Al aprobar, los temas se crean en el curso y cada uno recuerda sus páginas de este PDF (en lugar de las asignadas antes). Si ya hay un tema con el mismo
        nombre, se usa ese. Tus preguntas no se tocan.
      </p>
      {error && <p className="error" role="status">{error}</p>}

      {descartando ? (
        <div className="fila-botones">
          <button type="button" className="boton-secundario" onClick={() => setDescartando(false)}>No</button>
          <button type="button" className="boton-peligro" onClick={() => descartarPropuesta(fuente.id)}><Icono nombre="papelera" />Sí, descartar (se pierde lo pagado)</button>
        </div>
      ) : (
        <div className="fila-botones">
          <button type="button" className="boton-peligro-suave" onClick={() => setDescartando(true)}><Icono nombre="papelera" />Descartar</button>
          <button type="button" className="boton-principal" disabled={ocupado || hayErrores || marcadas.length === 0} onClick={aprobar}>
            {ocupado
              ? 'Creando…'
              : `Aprobar y crear ${marcadas.length} ${marcadas.length === 1 ? 'tema' : 'temas'}${sugeridosMarcados.length ? ` (+${sugeridosMarcados.length} sugerido${sugeridosMarcados.length === 1 ? '' : 's'})` : ''}`}
          </button>
        </div>
      )}
    </div>
  )
}

// Un tema de la propuesta, plegado: casilla, nombre y páginas. Al tocarlo se abre para leerlo y
// corregirlo. Si tiene un error, se ve aunque esté cerrado.
function FilaPlegada(props: { marcado: boolean; alMarcar: () => void; nombre: string; detalle: string; problema: string; children: ReactNode }) {
  const [abierta, setAbierta] = useState(false)
  return (
    <div className={`tarjeta plegado${props.marcado ? '' : ' desmarcada'}${props.problema ? ' con-error' : ''}`}>
      <div className="plegado-fila">
        <input type="checkbox" aria-label={`Crear el tema ${props.nombre}`} checked={props.marcado} onChange={props.alMarcar} />
        <button type="button" className="plegado-cabecera" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>
          <span className="plegado-texto">
            <strong>{props.nombre}</strong>
            <span className="tenue">{props.detalle}</span>
            {props.problema && <span className="error">{props.problema}</span>}
          </span>
          <Icono nombre="derecha" clase="flecha" />
        </button>
      </div>
      {abierta && <div className="plegado-contenido">{props.children}</div>}
    </div>
  )
}

const listaDePaginas = (numeros: number[]) => {
  const r = rangosDePaginas(numeros)
  return `${numeros.length === 1 ? 'p.' : 'pp.'} ${rangosATexto(r).replace(/-/g, '–')}`
}
