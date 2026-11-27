import { beforeEach, describe, expect, it, vi } from 'vitest'
import { liveQuery } from 'dexie'
import { db } from './db.ts'
import { crearCurso } from './cursos.ts'
import { crearRespaldo, type Respaldo } from './respaldo.ts'
import { crearTurnos, ejecutarExportacion, motivoError, type Mensaje } from './exportar.ts'
import { fechaLegible } from './fechas.ts'

function dependencias(cambios: Partial<Parameters<typeof ejecutarExportacion>[3]> = {}) {
  return {
    descargar: vi.fn(),
    compartir: vi.fn(async () => true),
    marcar: vi.fn(async () => {}),
    ...cambios,
  }
}

describe('Exportar y Compartir', () => {
  it('si la descarga sale bien, el mensaje es verde y se anota la fecha', async () => {
    const dep = dependencias()
    const m = await ejecutarExportacion('descargar', '{}', 'r.json', dep)
    expect(m).toEqual({ tipo: 'ok', texto: 'Listo: se descargó “r.json”.' })
    expect(dep.marcar).toHaveBeenCalledOnce()
  })

  it('si se cierra la ventana de compartir sin elegir, no hay mensaje ni fecha', async () => {
    const dep = dependencias({ compartir: vi.fn(async () => false) })
    expect(await ejecutarExportacion('compartir', '{}', 'r.json', dep)).toBeUndefined()
    expect(dep.marcar).not.toHaveBeenCalled()
  })

  it('si compartir falla, el mensaje dice el motivo real', async () => {
    const dep = dependencias({
      compartir: vi.fn(async () => {
        throw new DOMException('Must be handling a user gesture', 'NotAllowedError')
      }),
    })
    const m = await ejecutarExportacion('compartir', '{}', 'r.json', dep)
    expect(m?.tipo).toBe('error')
    expect(m?.texto).toMatch(/^No se pudo compartir el respaldo: el sistema no permitió compartir/)
    expect(m?.texto).toContain('(NotAllowedError)')
    expect(dep.marcar).not.toHaveBeenCalled()
  })

  it('si la descarga falla, no dice "crear el respaldo" sino "descargar"', async () => {
    const dep = dependencias({
      descargar: vi.fn(() => {
        throw new Error('sin permiso')
      }),
    })
    const m = await ejecutarExportacion('descargar', '{}', 'r.json', dep)
    expect(m).toEqual({ tipo: 'error', texto: 'No se pudo descargar el archivo: sin permiso (Error).' })
  })

  it('si el archivo salió pero no se anotó la fecha, lo dice así', async () => {
    const dep = dependencias({
      marcar: vi.fn(async () => {
        throw new DOMException('lleno', 'QuotaExceededError')
      }),
    })
    const m = await ejecutarExportacion('descargar', '{}', 'r.json', dep)
    expect(m?.tipo).toBe('error')
    expect(m?.texto).toContain('Listo: se descargó')
    expect(m?.texto).toContain('no queda espacio libre en el dispositivo (QuotaExceededError)')
  })
})

describe('el mensaje rojo no tapa una acción que salió bien', () => {
  // Reproduce lo que pasó en el celular: Compartir queda esperando, Miky toca Exportar
  // (sale bien) y después Compartir termina con error.
  it('una acción vieja que falla tarde no reemplaza el mensaje verde', async () => {
    const turnos = crearTurnos()
    let pantalla: Mensaje | undefined
    let fallarCompartir: (e: unknown) => void = () => {}

    const turnoCompartir = turnos.nuevo()
    const compartir = ejecutarExportacion('compartir', '{}', 'r.json', dependencias({
      compartir: () => new Promise<boolean>((_, rechazar) => { fallarCompartir = rechazar }),
    })).then((m) => { if (turnoCompartir.vigente()) pantalla = m })

    const turnoExportar = turnos.nuevo()
    pantalla = undefined
    const m = await ejecutarExportacion('descargar', '{}', 'r.json', dependencias())
    if (turnoExportar.vigente()) pantalla = m
    expect(pantalla?.tipo).toBe('ok')

    fallarCompartir(new DOMException('An earlier share has not yet completed.', 'InvalidStateError'))
    await compartir
    expect(pantalla).toEqual({ tipo: 'ok', texto: 'Listo: se descargó “r.json”.' })
  })
})

describe('motivo del error', () => {
  it('explica los errores conocidos y deja el nombre técnico', () => {
    expect(motivoError(new DOMException('x', 'InvalidStateError'))).toBe(
      'todavía hay abierta una ventana de compartir anterior. Ciérrala, o cierra y vuelve a abrir la app (InvalidStateError)',
    )
  })
  it('para errores desconocidos muestra su texto', () => {
    expect(motivoError(new TypeError('algo raro'))).toBe('algo raro (TypeError)')
    expect(motivoError('texto suelto')).toBe('texto suelto')
  })
})

describe('respaldo preparado de antemano', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()))
  })

  it('se rehace solo cuando cambian los datos', async () => {
    const recibidos: Respaldo[] = []
    const sub = liveQuery(() => crearRespaldo()).subscribe({ next: (r) => recibidos.push(r) })
    await vi.waitFor(() => expect(recibidos.length).toBe(1))
    expect(recibidos[0].tablas.cursos).toHaveLength(0)

    await crearCurso({ nombre: 'Física I', ciclo: '', tipos: ['teoria'], dificultad: 3, horasSemana: 3, metaRecuerdo: 0.9, examenes: [] })
    await vi.waitFor(() => expect(recibidos.at(-1)?.tablas.cursos).toHaveLength(1))
    sub.unsubscribe()
  })
})

describe('fecha del último respaldo', () => {
  it('usa la hora de Lima: 8 p. m. del 27 sigue siendo el 27', () => {
    // 2026-11-28 01:00 en hora universal = 2026-11-27 20:00 en Lima.
    const texto = fechaLegible('2026-11-28T01:00:00.000Z')
    expect(texto).toBe(new Date(2026, 10, 27).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' }))
    expect(texto).toContain('27')
  })
})
