import { beforeEach, describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { borrarCarpeta, carpetasDelCurso, crearCarpeta, moverFuentes, renombrarCarpeta, repartirFuentes } from './carpetas.ts'
import { borrarCurso, crearCurso, type DatosCurso } from './cursos.ts'
import { db } from './db.ts'
import { borrarFuente, partesDeFuente, releerPdf, subirImagen, subirPdf, type LectorPdf } from './fuentes.ts'
import { crearArchivoRespaldo, crearRespaldo, leerRespaldo, restaurarRespaldo } from './respaldo.ts'

const base: DatosCurso = { nombre: 'Química', ciclo: '', tipos: ['teoria'], dificultad: 3, horasSemana: 4, metaRecuerdo: 0.9, examenes: [] }
const lector: LectorPdf = async () => ({
  paginas: [{ numero: 1, texto: 'Texto' }],
  partes: [{ titulo: 'Todo', desde: 1, hasta: 1, sugerirTema: false, secciones: [] }],
  metodo: 'indice',
  sinTexto: false,
})
const blob = () => new Blob(['%PDF'], { type: 'application/pdf' })
const enCarpeta = (curso: string, nombre: string, carpeta?: string) => subirPdf(curso, blob(), nombre, lector, undefined, undefined, carpeta)
const carpetaDe = async (id: string) => (await db.fuentes.get(id))!.carpetaId

let curso: string
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  curso = await crearCurso(base)
})

describe('carpetas', () => {
  it('se crean con nombre, en orden (Semana 2 antes que Semana 10) y sin repetir dentro del curso', async () => {
    await crearCarpeta(curso, 'Semana 10')
    const dos = await crearCarpeta(curso, '  Semana 2 ')
    expect((await carpetasDelCurso(curso)).map((c) => c.nombre)).toEqual(['Semana 2', 'Semana 10'])
    await expect(crearCarpeta(curso, '  ')).rejects.toThrow(/nombre/)
    await expect(crearCarpeta(curso, 'semana 2')).rejects.toThrow(/Ya hay una carpeta/)
    await expect(renombrarCarpeta(dos, 'SEMANA 10')).rejects.toThrow(/Ya hay una carpeta/)
    await renombrarCarpeta(dos, 'SEMANA 2') // el suyo propio sí
    await crearCarpeta(await crearCurso(base), 'Semana 10') // en otro curso también
    expect((await carpetasDelCurso(curso)).map((c) => c.nombre)).toEqual(['SEMANA 2', 'Semana 10'])
  })

  it('subir dentro de una carpeta deja ahí el PDF y la foto', async () => {
    const c = await crearCarpeta(curso, 'Labs')
    const p = await enCarpeta(curso, 'a.pdf', c)
    const f = await subirImagen(curso, blob(), 'f.jpg', async (x) => x, undefined, c)
    expect([await carpetaDe(p), await carpetaDe(f)]).toEqual([c, c])
    expect((await db.fuentes.get(p))!.estado).toBe('lista')
    await releerPdf(p, lector)
    expect(await carpetaDe(p)).toBe(c)
  })

  it('si la carpeta ya no existe o es de otro curso, la fuente queda suelta y no se pierde', async () => {
    const c = await crearCarpeta(curso, 'Labs')
    await borrarCarpeta(c)
    expect(await carpetaDe(await enCarpeta(curso, 'a.pdf', c))).toBeUndefined()
    const ajena = await crearCarpeta(await crearCurso(base), 'Otra')
    expect(await carpetaDe(await enCarpeta(curso, 'b.pdf', ajena))).toBeUndefined()
  })

  it('mover y borrar mientras se lee el PDF no se deshace al terminar la lectura', async () => {
    const c = await crearCarpeta(curso, 'Labs')
    const id = await subirPdf(curso, blob(), 'a.pdf', async (...x) => {
      await borrarCarpeta(c)
      return lector(...x)
    }, undefined, undefined, c)
    expect(await db.fuentes.get(id)).toMatchObject({ estado: 'lista', paginas: 1 })
    expect(await carpetaDe(id)).toBeUndefined()
  })

  it('mueve varias a una carpeta y de vuelta al curso, nunca a otro curso', async () => {
    const [c, d] = [await crearCarpeta(curso, 'A'), await crearCarpeta(curso, 'B')]
    const ids = [await enCarpeta(curso, '1.pdf'), await enCarpeta(curso, '2.pdf', c)]
    await moverFuentes(ids, d)
    expect(await Promise.all(ids.map(carpetaDe))).toEqual([d, d])
    await moverFuentes([ids[0], 'no-existe'], null)
    expect(await Promise.all(ids.map(carpetaDe))).toEqual([undefined, d])
    const ajena = await crearCarpeta(await crearCurso(base), 'Otra')
    await expect(moverFuentes(ids, ajena)).rejects.toThrow(/mismo curso/)
    await expect(moverFuentes(ids, 'no-existe')).rejects.toThrow(/ya no existe/)
    expect(await Promise.all(ids.map(carpetaDe))).toEqual([undefined, d])
  })

  it('borrar una carpeta devuelve sus fuentes al curso, enteras y con sus temas', async () => {
    const [c, d] = [await crearCarpeta(curso, 'A'), await crearCarpeta(curso, 'B')]
    const [uno, dos] = [await enCarpeta(curso, '1.pdf', c), await enCarpeta(curso, '2.pdf', d)]
    const partes = await partesDeFuente(uno)
    await borrarCarpeta(c)
    expect((await carpetasDelCurso(curso)).map((x) => x.id)).toEqual([d])
    expect([await carpetaDe(uno), await carpetaDe(dos)]).toEqual([undefined, d])
    expect(await partesDeFuente(uno)).toEqual(partes)
    expect([await db.archivos.count(), await db.paginas.count()]).toEqual([2, 2])
  })

  it('ninguna fuente queda escondida: la que apunta a una carpeta perdida cuenta como suelta', async () => {
    const c = await crearCarpeta(curso, 'A')
    const [uno, dos, tres] = [await enCarpeta(curso, '1.pdf', c), await enCarpeta(curso, '2.pdf'), await enCarpeta(curso, '3.pdf')]
    await db.fuentes.update(tres, { carpetaId: 'perdida' })
    const r = repartirFuentes(await db.fuentes.toArray(), await carpetasDelCurso(curso))
    expect(r.porCarpeta.get(c)!.map((f) => f.id)).toEqual([uno])
    expect(r.sueltas.map((f) => f.id).sort()).toEqual([dos, tres].sort())
  })

  it('borrar una fuente deja su carpeta; borrar el curso borra solo sus carpetas', async () => {
    const otro = await crearCurso(base)
    await crearCarpeta(otro, 'Queda')
    const c = await crearCarpeta(curso, 'A')
    await borrarFuente(await enCarpeta(curso, '1.pdf', c))
    expect(await carpetasDelCurso(curso)).toHaveLength(1)
    await borrarCurso(curso)
    expect((await db.carpetas.toArray()).map((x) => x.nombre)).toEqual(['Queda'])
  })
})

describe('carpetas en el respaldo', () => {
  it.each([false, true])('vuelven con sus fuentes dentro (con archivos: %s)', async (conFuentes) => {
    const c = await crearCarpeta(curso, 'Labs')
    const id = await enCarpeta(curso, '1.pdf', c)
    const texto = await (await crearArchivoRespaldo(conFuentes)).text()
    const antes = await db.carpetas.toArray()
    await borrarCarpeta(c)
    await crearCarpeta(curso, 'Sobra')
    await restaurarRespaldo(leerRespaldo(texto))
    expect(await db.carpetas.toArray()).toEqual(antes)
    expect(await carpetaDe(id)).toBe(c)
  })

  it('un respaldo anterior, sin carpetas, se importa igual y las fuentes quedan sueltas', async () => {
    const id = await enCarpeta(curso, '1.pdf')
    const viejo = await crearRespaldo()
    delete viejo.tablas.carpetas
    await crearCarpeta(curso, 'Sobra')
    await restaurarRespaldo(leerRespaldo(JSON.stringify(viejo)))
    expect(await db.carpetas.count()).toBe(0)
    expect(await carpetaDe(id)).toBeUndefined()
  })

  it('rechaza una carpeta incompleta', async () => {
    const r = await crearRespaldo()
    expect(() => leerRespaldo(JSON.stringify({ ...r, tablas: { ...r.tablas, carpetas: [{ id: 'x' }] } }))).toThrow(/carpeta incompleta/)
  })
})

describe('actualizar desde la versión anterior', () => {
  it('conserva lo guardado y deja las fuentes sueltas', async () => {
    await db.delete()
    const vieja = new Dexie('app-estudio')
    vieja.version(6).stores({
      cursos: 'id, estado', dispositivo: 'clave', tarjetas: 'id, cursoId, temaId', intentos: 'id, tarjetaId, cursoId, dia', ajustes: 'clave', temas: 'id, cursoId',
      fuentes: 'id, cursoId', archivos: 'fuenteId', paginas: 'id, fuenteId', partes: 'id, fuenteId, cursoId, *temaIds', proveedores: 'id', consumos: 'id, dia', generaciones: 'id, temaId, parteId',
    })
    const fuente = { id: 'f', cursoId: 'c', nombre: 'a.pdf' }
    await vieja.table('fuentes').add(fuente)
    await vieja.table('tarjetas').add({ id: 't', cursoId: 'c', temaId: 'x', revision: 'pendiente' })
    vieja.close()
    await db.open()
    expect(await db.fuentes.get('f')).toEqual(fuente)
    expect(await db.tarjetas.count()).toBe(1) // la limpieza de la versión 6 no se repite
    expect(await db.carpetas.count()).toBe(0)
  })
})
