import { describe, expect, it } from 'vitest'
import { datosFueraDeFuentes, segmentosIA, sinMarcas, tieneAgregadoIA } from './marcas.ts'
import { interpretarPreguntas, pedidoDePreguntas } from './preguntas.ts'

// Lo que añade la IA y no está en las fuentes (hito 5b). Textos inventados para la prueba.

describe('marcas [IA]', () => {
  it('separa lo normal de lo añadido, aunque falte cerrar la marca', () => {
    expect(segmentosIA('La potencia crece con v³. [IA]Igual que el arrastre.[/IA] Fin.')).toEqual([
      { texto: 'La potencia crece con v³. ', ia: false },
      { texto: 'Igual que el arrastre.', ia: true },
      { texto: ' Fin.', ia: false },
    ])
    expect(segmentosIA('Uno [IA]sin cerrar')).toEqual([
      { texto: 'Uno ', ia: false },
      { texto: 'sin cerrar', ia: true },
    ])
    expect(sinMarcas('a [IA]b[/IA] c')).toBe('a b c')
  })

  it('una pregunta está marcada si tiene marcas o el registro de lo añadido', () => {
    expect(tieneAgregadoIA({ pregunta: '¿Por qué?', respuesta: 'Porque sí.' })).toBe(false)
    expect(tieneAgregadoIA({ pregunta: '¿Por qué?', respuesta: '[IA]Porque…[/IA]' })).toBe(true)
    expect(tieneAgregadoIA({ pregunta: 'a', respuesta: 'b', agregadoIA: { notas: [], datos: ['1,225'] } })).toBe(true)
  })
})

describe('números que no están en las fuentes', () => {
  const fuentes = '[Página 6]\nLa densidad del aire es 1.225 kg/m³ y el rotor mide 80 m. Arranca con 3,5 m/s.'

  it('marca los números nuevos, sin importar coma o punto', () => {
    expect(datosFueraDeFuentes('Con ρ = 1,225 y un rotor de 80 m a 12 m/s, P = 3400 kW.', fuentes)).toEqual(['12', '3400'])
    expect(datosFueraDeFuentes('Arranca con 3.5 m/s.', fuentes)).toEqual([])
  })

  it('no cuenta los números chicos ni las citas de páginas', () => {
    expect(datosFueraDeFuentes('Se multiplica por 8 (2 al cubo); ver página 45 y pp. 46.', fuentes)).toEqual([])
  })
})

describe('preguntas con lo añadido por la IA', () => {
  it('guarda lo que dice que añadió y los números que no encontró la app', () => {
    const r = interpretarPreguntas(
      JSON.stringify({
        preguntas: [
          {
            tipo: 'relacionar',
            pregunta: '¿Cómo se relaciona la curva de potencia (p. 7) con P = ½ρAv³ (p. 3)?',
            respuesta: 'Bajo la nominal sigue v³. [IA]Por encima, el control de paso limita la potencia a 2000 kW.[/IA]',
            paginas: [7, 3, 99],
            agregado_ia: ['Cómo funciona el control de paso', ''],
          },
        ],
      }),
      { desde: 6, hasta: 8, texto: '' },
      6,
      { fuentes: 'P = ½ρAv³ … velocidad nominal', total: 10 },
    )
    expect(r[0]).toMatchObject({ tipo: 'relacionar', paginas: [3, 7], agregadoIA: ['Cómo funciona el control de paso'], datosFuera: ['2000'] })
  })
})

describe('pedido de preguntas con contexto', () => {
  const base = { curso: 'Energías renovables', tema: 'Curva de potencia', enfoque: 'entender' as const, fuente: 'Diapositivas', trozo: { desde: 6, hasta: 9, texto: '[Página 6]\nCurva' } }

  it('con el documento completo pide preguntas de las páginas del tema y que relacionen con otras', () => {
    const p = pedidoDePreguntas({ ...base, contexto: { tipo: 'documento', texto: '[Página 1]\nTodo el documento', total: 62 } })
    const texto = p.mensajes[0].texto
    expect(texto).toContain('documento completo (62 páginas)')
    expect(texto).toContain('preguntas sobre las páginas 6–9')
    expect(texto).toContain('Todo el documento')
    expect(texto).not.toContain('[Página 6]\nCurva') // el tema ya va dentro del documento
  })

  it('con el resumen manda el texto del tema y el resumen aparte', () => {
    const texto = pedidoDePreguntas({ ...base, contexto: { tipo: 'resumen', texto: 'Resumen del libro' } }).mensajes[0].texto
    expect(texto).toContain('<resumen>\nResumen del libro')
    expect(texto).toContain('<texto_de_estudio>\n[Página 6]\nCurva')
  })

  it('un tema sugerido sin fuentes pide marcar todo como añadido', () => {
    const texto = pedidoDePreguntas({ ...base, trozo: { desde: 0, hasta: 0, texto: '' }, sinFuentes: { motivo: 'Hace falta para la potencia.' } }).mensajes[0].texto
    expect(texto).toContain('NO está en las fuentes')
    expect(texto).toContain('encierra TODAS las preguntas')
    expect(texto).not.toContain('<texto_de_estudio>')
  })
})
