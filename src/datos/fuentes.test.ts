import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db.ts'
import { borrarCurso, crearCurso, type DatosCurso } from './cursos.ts'
import {
  asignarTemas,
  borrarFuente,
  crearTemasDesdePartes,
  guardarOrdenFuentes,
  leerOrdenFuentes,
  ordenarFuentes,
  partesDeFuente,
  partesDeTema,
  releerPdf,
  renombrarFuente,
  subirImagen,
  subirPdf,
  textoDeParte,
  type LectorPdf,
} from './fuentes.ts'
import { borrarTema, crearTema, temasDelCurso, unirTemas } from './temario.ts'
import { crearArchivoRespaldo, crearRespaldo, leerRespaldo, restaurarRespaldo, resumirRespaldo } from './respaldo.ts'
import type { ResultadoPdf } from '../fuentes/leerPdf.ts'

const base: DatosCurso = { nombre: 'Química', ciclo: '', tipos: ['teoria'], dificultad: 3, horasSemana: 4, metaRecuerdo: 0.9, examenes: [] }

// Lector falso: simula un libro de 30 páginas con dos capítulos.
const resultado: ResultadoPdf = {
  paginas: Array.from({ length: 30 }, (_, i) => ({ numero: i + 1, texto: `Texto de la página ${i + 1}` })),
  partes: [
    { titulo: 'Páginas iniciales', desde: 1, hasta: 4, sugerirTema: false, secciones: [] },
    { titulo: '1 Materia', desde: 5, hasta: 16, sugerirTema: true, secciones: [{ titulo: '1.1 Estados', desde: 6, hasta: 9, sugerirTema: false, secciones: [] }] },
    { titulo: '2 Gases', desde: 17, hasta: 30, sugerirTema: true, secciones: [] },
  ],
  metodo: 'indice',
  sinTexto: false,
}
const lector: LectorPdf = async (_archivo, alAvanzar) => {
  alAvanzar?.(30, 30)
  return resultado
}
const pdf = () => new Blob([new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55])], { type: 'application/pdf' }) // "%PDF-1.7"

let curso: string
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  curso = await crearCurso(base)
})

describe('subir un PDF', () => {
  it('guarda el archivo, el texto de cada página y las partes en orden', async () => {
    const avance: number[] = []
    const id = await subirPdf(curso, pdf(), 'libro.pdf', lector, (h) => avance.push(h))
    const fuente = (await db.fuentes.get(id))!
    expect(fuente).toMatchObject({ cursoId: curso, tipo: 'pdf', nombre: 'libro.pdf', paginas: 30, metodo: 'indice', estado: 'lista', bytes: 8 })
    expect(await db.paginas.where('fuenteId').equals(id).count()).toBe(30)
    expect((await db.archivos.get(id))!.datos.size).toBe(8)
    const partes = await partesDeFuente(id)
    expect(partes.map((p) => [p.titulo, p.desde, p.hasta, p.padreId === null])).toEqual([
      ['Páginas iniciales', 1, 4, true],
      ['1 Materia', 5, 16, true],
      ['1.1 Estados', 6, 9, false],
      ['2 Gases', 17, 30, true],
    ])
    expect(partes[2].padreId).toBe(partes[1].id)
    expect(avance).toEqual([30])
  })

  it('si la lectura falla, la fuente queda con el error y se puede volver a leer', async () => {
    const id = await subirPdf(curso, pdf(), 'roto.pdf', async () => {
      throw new Error('archivo dañado')
    })
    expect(await db.fuentes.get(id)).toMatchObject({ estado: 'error', error: 'No se pudo leer el PDF: archivo dañado' })
    await releerPdf(id, lector)
    expect(await db.fuentes.get(id)).toMatchObject({ estado: 'lista', paginas: 30 })
    expect((await db.fuentes.get(id))!.error).toBeUndefined()
  })

  it('un PDF escaneado queda como "sin texto"', async () => {
    const id = await subirPdf(curso, pdf(), 'escaneado.pdf', async () => ({ ...resultado, sinTexto: true, metodo: 'bloques' }))
    expect((await db.fuentes.get(id))!.estado).toBe('sin-texto')
  })

  it('da el texto de una parte, página por página', async () => {
    const id = await subirPdf(curso, pdf(), 'libro.pdf', lector)
    const seccion = (await partesDeFuente(id))[2]
    expect((await textoDeParte(seccion.id)).map((p) => p.numero)).toEqual([6, 7, 8, 9])
    expect((await textoDeParte(seccion.id))[0].texto).toBe('Texto de la página 6')
  })
})

describe('fotos', () => {
  it('se guardan reducidas, como una fuente de una sola parte', async () => {
    const original = new Blob([new Uint8Array(1000)], { type: 'image/jpeg' })
    const id = await subirImagen(curso, original, 'apuntes-clase-3.jpg', async () => new Blob([new Uint8Array(100)], { type: 'image/jpeg' }))
    expect(await db.fuentes.get(id)).toMatchObject({ tipo: 'imagen', bytes: 100, paginas: 1, estado: 'lista' })
    expect((await partesDeFuente(id)).map((p) => p.titulo)).toEqual(['apuntes-clase-3'])
  })
})

describe('partes y temas', () => {
  it('crea temas desde los capítulos elegidos, en orden, y les asigna su parte', async () => {
    const id = await subirPdf(curso, pdf(), 'libro.pdf', lector)
    const partes = await partesDeFuente(id)
    const temas = await crearTemasDesdePartes([partes[3].id, partes[1].id])
    expect((await temasDelCurso(curso)).map((t) => t.nombre)).toEqual(['1 Materia', '2 Gases'])
    expect((await partesDeTema(temas[0])).map((p) => p.titulo)).toEqual(['1 Materia'])
    expect((await partesDeTema(temas[1])).map((p) => p.titulo)).toEqual(['2 Gases'])
  })

  it('una parte puede ir a varios temas, y un tema puede tener partes de varias fuentes', async () => {
    const a = await subirPdf(curso, pdf(), 'a.pdf', lector)
    const b = await subirPdf(curso, pdf(), 'b.pdf', lector)
    const tema = await crearTema(curso, 'Gases')
    const otro = await crearTema(curso, 'Repaso general')
    const gasesA = (await partesDeFuente(a))[3]
    const gasesB = (await partesDeFuente(b))[3]
    await asignarTemas(gasesA.id, [tema, otro, tema])
    await asignarTemas(gasesB.id, [tema])
    expect((await db.partes.get(gasesA.id))!.temaIds).toEqual([tema, otro])
    expect(await partesDeTema(tema)).toHaveLength(2)
  })

  it('al borrar un tema, sus partes quedan sin ese tema; al unir, pasan al otro', async () => {
    const id = await subirPdf(curso, pdf(), 'libro.pdf', lector)
    const [, materia, , gases] = await partesDeFuente(id)
    const t1 = await crearTema(curso, 'T1')
    const t2 = await crearTema(curso, 'T2')
    const t3 = await crearTema(curso, 'T3')
    await asignarTemas(materia.id, [t1])
    await asignarTemas(gases.id, [t2, t3])
    await unirTemas(t1, t2)
    expect((await db.partes.get(materia.id))!.temaIds).toEqual([t2])
    await borrarTema(t2)
    expect((await db.partes.get(materia.id))!.temaIds).toEqual([])
    expect((await db.partes.get(gases.id))!.temaIds).toEqual([t3])
  })

  it('borrar una fuente borra su archivo, su texto y sus partes', async () => {
    const id = await subirPdf(curso, pdf(), 'libro.pdf', lector)
    await borrarFuente(id)
    for (const t of [db.fuentes, db.archivos, db.paginas, db.partes]) expect(await t.count()).toBe(0)
  })

  it('borrar el curso borra sus fuentes', async () => {
    await subirPdf(curso, pdf(), 'libro.pdf', lector)
    await subirImagen(curso, pdf(), 'foto.jpg', async (x) => x)
    await borrarCurso(curso)
    for (const t of [db.fuentes, db.archivos, db.paginas, db.partes]) expect(await t.count()).toBe(0)
  })
})

describe('renombrar y ordenar fuentes', () => {
  it('renombrar cambia solo el nombre; en una foto, también el de su parte', async () => {
    const id = await subirPdf(curso, pdf(), 'libro.pdf', lector)
    const foto = await subirImagen(curso, pdf(), 'IMG_001.jpg', async (x) => x)
    await renombrarFuente(id, '  Energía eólica ')
    await renombrarFuente(foto, 'Pizarra clase 3.jpg')
    expect(await db.fuentes.get(id)).toMatchObject({ nombre: 'Energía eólica', paginas: 30, estado: 'lista' })
    expect((await partesDeFuente(id)).map((p) => p.titulo)).toContain('1 Materia')
    expect((await partesDeFuente(foto)).map((p) => p.titulo)).toEqual(['Pizarra clase 3'])
    await expect(renombrarFuente(id, '   ')).rejects.toThrow(/nombre/)
  })

  it('ordena por nombre (Clase 2 antes que Clase 10) o por fecha de subida, y recuerda la elección', async () => {
    await subirPdf(curso, pdf(), 'Clase 10.pdf', lector, undefined, new Date('2026-12-01T10:00:00Z'))
    await subirPdf(curso, pdf(), 'clase 2.pdf', lector, undefined, new Date('2026-12-03T10:00:00Z'))
    await subirPdf(curso, pdf(), 'Álgebra.pdf', lector, undefined, new Date('2026-12-02T10:00:00Z'))
    const fuentes = await db.fuentes.toArray()
    const en = (o: Parameters<typeof ordenarFuentes>[1]) => ordenarFuentes(fuentes, o).map((f) => f.nombre)
    expect(en('nombre')).toEqual(['Álgebra.pdf', 'clase 2.pdf', 'Clase 10.pdf'])
    expect(en('recientes')).toEqual(['clase 2.pdf', 'Álgebra.pdf', 'Clase 10.pdf'])
    expect(en('antiguas')).toEqual(['Clase 10.pdf', 'Álgebra.pdf', 'clase 2.pdf'])
    expect(await leerOrdenFuentes()).toBe('recientes') // por defecto
    await guardarOrdenFuentes('nombre')
    expect(await leerOrdenFuentes()).toBe('nombre')
  })
})

describe('respaldo con y sin fuentes', () => {
  it('sin fuentes: no lleva archivos ni texto; al importarlo, las fuentes quedan "sin archivo"', async () => {
    const id = await subirPdf(curso, pdf(), 'libro.pdf', lector)
    const r = await crearRespaldo()
    expect(r.incluyeFuentes).toBe(false)
    expect(r.tablas.archivos).toBeUndefined()
    expect(r.tablas.paginas).toBeUndefined()
    expect(r.tablas.partes).toHaveLength(4)

    await restaurarRespaldo(leerRespaldo(JSON.stringify(r)))
    expect((await db.fuentes.get(id))!.estado).toBe('sin-archivo')
    expect(await db.archivos.count()).toBe(0)
    expect(await partesDeFuente(id)).toHaveLength(4) // las partes y sus temas se conservan
  })

  it('con fuentes: el archivo vuelve idéntico, byte por byte, junto con su texto', async () => {
    // Un archivo de unos 7 MB, para que se pase a base64 en varios trozos.
    const bytes = new Uint8Array(7 * 1024 * 1024 + 5)
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + 7) % 256
    const id = await subirPdf(curso, new Blob([bytes], { type: 'application/pdf' }), 'grande.pdf', lector)
    const foto = await subirImagen(curso, new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }), 'f.jpg', async (x) => x)

    const archivo = await crearArchivoRespaldo(true)
    const r = leerRespaldo(await archivo.text())
    expect(resumirRespaldo(r)).toMatchObject({ fuentes: 2, incluyeFuentes: true })

    await Promise.all(db.tables.map((t) => t.clear()))
    await restaurarRespaldo(r)
    const vuelto = new Uint8Array(await (await db.archivos.get(id))!.datos.arrayBuffer())
    expect(vuelto.length).toBe(bytes.length)
    expect(vuelto.every((b, i) => b === bytes[i])).toBe(true)
    expect((await db.archivos.get(foto))!.datos.type).toBe('image/jpeg')
    expect(await db.paginas.count()).toBe(30)
    expect((await db.fuentes.get(id))!.estado).toBe('lista')
  })

  it('sin fuentes, el archivo de respaldo es liviano', async () => {
    await subirPdf(curso, new Blob([new Uint8Array(2 * 1024 * 1024)]), 'grande.pdf', lector)
    expect((await crearArchivoRespaldo(false)).size).toBeLessThan(20_000)
  })

  it('rechaza un archivo de fuente incompleto', () => {
    const texto = JSON.stringify({ app: 'app-estudio', formato: 1, creado: '', incluyeFuentes: true, tablas: { cursos: [], archivos: [{ fuenteId: 'x' }] } })
    expect(() => leerRespaldo(texto)).toThrow(/archivo de fuente incompleto/)
  })
})
