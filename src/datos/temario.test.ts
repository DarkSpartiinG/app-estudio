import { beforeEach, describe, expect, it } from 'vitest'
import { db } from './db.ts'
import { borrarCurso, crearCurso, type DatosCurso } from './cursos.ts'
import { registrarRespuesta } from './repaso.ts'
import { crearRespaldo, leerRespaldo, restaurarRespaldo } from './respaldo.ts'
import {
  borrarPregunta,
  borrarTema,
  borrarTemasVacios,
  cambiarEnfoque,
  crearPregunta,
  crearTema,
  dividirTema,
  editarPregunta,
  moverTemaA,
  renombrarTema,
  restaurarTema,
  pareceDePaginaSuelta,
  perdidasDelTema,
  temasDelCurso,
  temasVacios,
  unirTemas,
} from './temario.ts'

const base: DatosCurso = { nombre: 'Física I', ciclo: '', tipos: ['teoria'], dificultad: 3, horasSemana: 4, metaRecuerdo: 0.9, examenes: [] }
const nombres = async (cursoId: string) => (await temasDelCurso(cursoId)).map((t) => `${t.orden}:${t.nombre}`)
const p = (texto: string) => ({ tipo: 'pregunta' as const, pregunta: texto, respuesta: `R de ${texto}` })

let curso: string
beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  curso = await crearCurso(base)
})

describe('temario manual', () => {
  it('crea temas en orden, los renombra y cambia su enfoque', async () => {
    const a = await crearTema(curso, '  Cinemática ')
    await crearTema(curso, 'Dinámica')
    expect(await nombres(curso)).toEqual(['0:Cinemática', '1:Dinámica'])
    await renombrarTema(a, 'Cinemática 1D')
    await cambiarEnfoque(a, 'practicar')
    const t = await db.temas.get(a)
    expect(t).toMatchObject({ nombre: 'Cinemática 1D', enfoque: 'practicar' })
    expect((await temasDelCurso(curso))[1].enfoque).toBe('entender') // por defecto
  })

  it('no acepta nombres vacíos', async () => {
    await expect(crearTema(curso, '   ')).rejects.toThrow(/nombre/)
  })

  it('mueve un tema a cualquier posición, sin salirse de la lista', async () => {
    const a = await crearTema(curso, 'A')
    await crearTema(curso, 'B')
    const c = await crearTema(curso, 'C')
    await moverTemaA(c, 0)
    expect(await nombres(curso)).toEqual(['0:C', '1:A', '2:B'])
    await moverTemaA(a, 99)
    expect(await nombres(curso)).toEqual(['0:C', '1:B', '2:A'])
    await moverTemaA(c, 1)
    expect(await nombres(curso)).toEqual(['0:B', '1:C', '2:A'])
  })

  it('unir pasa las preguntas con su memoria e historial al otro tema', async () => {
    const a = await crearTema(curso, 'A')
    const b = await crearTema(curso, 'B')
    await crearTema(curso, 'C')
    const q = await crearPregunta(a, p('¿Qué es la velocidad?'))
    const intento = await registrarRespuesta({ tarjetaId: q, nota: 'bien', resultado: 'correcta' })
    const memoria = (await db.tarjetas.get(q))!.memoria

    await unirTemas(a, b)
    expect(await nombres(curso)).toEqual(['0:B', '1:C'])
    const t = (await db.tarjetas.get(q))!
    expect(t.temaId).toBe(b)
    expect(t.memoria).toEqual(memoria)
    expect((await db.intentos.get(intento.id))!.temaId).toBe(b)
  })

  it('dividir crea un tema nuevo justo debajo con las preguntas elegidas', async () => {
    const a = await crearTema(curso, 'Leyes de Newton')
    await crearTema(curso, 'Energía')
    const q1 = await crearPregunta(a, p('Primera ley'))
    const q2 = await crearPregunta(a, p('Segunda ley'))
    const q3 = await crearPregunta(a, p('Tercera ley'))
    await registrarRespuesta({ tarjetaId: q3, nota: 'bien', resultado: 'correcta' })

    const nuevo = await dividirTema(a, [q2, q3], 'Segunda y tercera ley')
    expect(await nombres(curso)).toEqual(['0:Leyes de Newton', '1:Segunda y tercera ley', '2:Energía'])
    expect((await db.tarjetas.get(q1))!.temaId).toBe(a)
    expect((await db.tarjetas.get(q2))!.temaId).toBe(nuevo)
    expect((await db.intentos.where('tarjetaId').equals(q3).first())!.temaId).toBe(nuevo)
  })

  it('dividir pide al menos una pregunta y que sean del tema', async () => {
    const a = await crearTema(curso, 'A')
    const b = await crearTema(curso, 'B')
    const deB = await crearPregunta(b, p('x'))
    await expect(dividirTema(a, [], 'Nuevo')).rejects.toThrow(/al menos una/)
    await expect(dividirTema(a, [deB], 'Nuevo')).rejects.toThrow(/no es de este tema/)
    expect(await nombres(curso)).toEqual(['0:A', '1:B'])
  })

  it('borrar un tema borra sus preguntas e historial y reordena los demás', async () => {
    await crearTema(curso, 'A')
    const b = await crearTema(curso, 'B')
    await crearTema(curso, 'C')
    const q = await crearPregunta(b, p('x'))
    await registrarRespuesta({ tarjetaId: q, nota: 'bien', resultado: 'correcta' })
    await borrarTema(b)
    expect(await nombres(curso)).toEqual(['0:A', '1:C'])
    expect(await db.tarjetas.count()).toBe(0)
    expect(await db.intentos.count()).toBe(0)
  })

  it('borrar el curso borra también sus temas', async () => {
    const a = await crearTema(curso, 'A')
    await crearPregunta(a, p('x'))
    await borrarCurso(curso)
    expect(await db.temas.count()).toBe(0)
    expect(await db.tarjetas.count()).toBe(0)
  })
})

describe('preguntas escritas a mano', () => {
  it('se crean nuevas, con su texto, y cambiar el texto no borra la memoria', async () => {
    const a = await crearTema(curso, 'A')
    const q = await crearPregunta(a, { tipo: 'ejercicio', pregunta: ' Calcula v ', respuesta: ' 5 m/s ' })
    let t = (await db.tarjetas.get(q))!
    expect(t).toMatchObject({ cursoId: curso, temaId: a, tipo: 'ejercicio', pregunta: 'Calcula v', respuesta: '5 m/s', origen: 'manual' })
    expect(t.memoria.lastReviewAt).toBeNull()

    await registrarRespuesta({ tarjetaId: q, nota: 'bien', resultado: 'correcta' })
    const memoria = (await db.tarjetas.get(q))!.memoria
    await editarPregunta(q, { tipo: 'ejercicio', pregunta: 'Calcula la velocidad', respuesta: '5 m/s' })
    t = (await db.tarjetas.get(q))!
    expect(t.pregunta).toBe('Calcula la velocidad')
    expect(t.memoria).toEqual(memoria)
  })

  it('pide pregunta y respuesta', async () => {
    const a = await crearTema(curso, 'A')
    await expect(crearPregunta(a, { tipo: 'pregunta', pregunta: '', respuesta: 'x' })).rejects.toThrow(/pregunta/)
    await expect(crearPregunta(a, { tipo: 'pregunta', pregunta: 'x', respuesta: ' ' })).rejects.toThrow(/respuesta/)
  })

  it('borrar una pregunta borra su historial', async () => {
    const a = await crearTema(curso, 'A')
    const q = await crearPregunta(a, p('x'))
    await registrarRespuesta({ tarjetaId: q, nota: 'bien', resultado: 'correcta' })
    await borrarPregunta(q)
    expect(await db.tarjetas.count()).toBe(0)
    expect(await db.intentos.count()).toBe(0)
  })

  it('el respaldo lleva temas y preguntas, y vuelven idénticos', async () => {
    const a = await crearTema(curso, 'A')
    await crearPregunta(a, p('x'))
    const antes = { temas: await db.temas.toArray(), tarjetas: await db.tarjetas.toArray() }
    const texto = JSON.stringify(await crearRespaldo())
    await Promise.all([db.temas.clear(), db.tarjetas.clear()])
    await restaurarRespaldo(leerRespaldo(texto))
    expect(await db.temas.toArray()).toEqual(antes.temas)
    expect(await db.tarjetas.toArray()).toEqual(antes.tarjetas)
  })

  it('rechaza un respaldo con un tema incompleto', () => {
    const texto = JSON.stringify({ app: 'app-estudio', formato: 1, creado: '', incluyeFuentes: false, tablas: { cursos: [], temas: [{ id: 'x' }] } })
    expect(() => leerRespaldo(texto)).toThrow(/tema incompleto/)
  })
})

describe('borrar varios temas vacíos', () => {
  it('reconoce los nombres de una página suelta', () => {
    for (const n of ['Diapositiva 1', 'diapositiva 62', ' Página 3 ', 'Slide 10', 'Lámina 4']) expect(pareceDePaginaSuelta(n)).toBe(true)
    for (const n of ['Diapositiva 1: el viento', 'Potencia del viento', '2 Gases', 'Diapositivas', 'Tema 3']) expect(pareceDePaginaSuelta(n)).toBe(false)
  })

  it('lista solo los que no tienen preguntas y marca solo los de una página suelta', async () => {
    await crearTema(curso, 'Diapositiva 1')
    const conPregunta = await crearTema(curso, 'Diapositiva 2')
    const porRevisar = await crearTema(curso, 'Diapositiva 3')
    await crearTema(curso, 'Potencia del viento') // recién creado con el índice: vacío, pero bueno
    await crearPregunta(conPregunta, p('a'))
    const idPendiente = await crearPregunta(porRevisar, p('b'))
    await db.tarjetas.update(idPendiente, { revision: 'pendiente' })
    expect((await temasVacios(curso)).map((v) => [v.tema.nombre, v.sugerido])).toEqual([
      ['Diapositiva 1', true],
      ['Potencia del viento', false],
    ])
  })

  it('borra los elegidos y no toca los que tienen preguntas, aunque se pidan', async () => {
    const a = await crearTema(curso, 'Diapositiva 1')
    const b = await crearTema(curso, 'Diapositiva 2')
    const bueno = await crearTema(curso, 'Potencia del viento')
    const c = await crearTema(curso, 'Diapositiva 3')
    await crearPregunta(b, p('a'))
    const otroCurso = await crearCurso({ ...base, nombre: 'Otro' })
    const ajeno = await crearTema(otroCurso, 'Diapositiva 1')
    await db.partes.add({ id: 'p1', fuenteId: 'f', cursoId: curso, padreId: null, titulo: 'Diapositiva 1', desde: 1, hasta: 1, orden: 0, sugerirTema: false, temaIds: [a, bueno] })

    expect((await temasVacios(curso)).find((v) => v.tema.id === a)?.conPaginas).toBe(true)
    expect(await borrarTemasVacios(curso, [a, b, c, ajeno])).toBe(2)
    expect(await nombres(curso)).toEqual(['0:Diapositiva 2', '1:Potencia del viento'])
    expect(await db.tarjetas.count()).toBe(1)
    expect((await db.partes.get('p1'))!.temaIds).toEqual([bueno])
    expect(await temasDelCurso(otroCurso)).toHaveLength(1)
  })
})

describe('eliminar un tema y deshacerlo', () => {
  it('cuenta lo que se perdería y, al deshacer, todo vuelve igual y en su lugar', async () => {
    const a = await crearTema(curso, 'A')
    const b = await crearTema(curso, 'B')
    await crearTema(curso, 'C')
    const p1 = await crearPregunta(b, p('1'))
    await crearPregunta(b, p('2'))
    const pendiente = await crearPregunta(b, p('3'))
    await db.tarjetas.update(pendiente, { revision: 'pendiente' })
    await crearPregunta(a, p('otra'))
    await registrarRespuesta({ tarjetaId: p1, nota: 'bien', resultado: 'correcta' })
    await db.partes.add({ id: 'p1', fuenteId: 'f', cursoId: curso, padreId: null, titulo: 'x', desde: 1, hasta: 3, orden: 0, sugerirTema: false, temaIds: [b, a] })
    await db.generaciones.add({ id: 'g1', temaId: b, parteId: 'p1', trozo: 0, desde: 1, hasta: 3, fecha: '', preguntas: 1, proveedor: 'claude' })
    expect(await perdidasDelTema(b)).toEqual({ aprobadas: 2, porRevisar: 1, repasos: 1 })

    const foto = async () => JSON.stringify(await Promise.all([db.temas, db.tarjetas, db.intentos, db.partes, db.generaciones].map((t) => t.toArray())))
    const antes = await foto()
    const copia = (await borrarTema(b))!
    expect(await nombres(curso)).toEqual(['0:A', '1:C'])
    expect([await db.tarjetas.count(), await db.intentos.count(), await db.generaciones.count()]).toEqual([1, 0, 0])
    expect((await db.partes.get('p1'))!.temaIds).toEqual([a])

    await restaurarTema(copia)
    expect(await foto()).toBe(antes)
    await restaurarTema(copia) // tocar dos veces no duplica nada
    expect(await foto()).toBe(antes)
  })

  it('no restaura un tema si su curso ya no existe', async () => {
    const a = await crearTema(curso, 'A')
    const copia = (await borrarTema(a))!
    await borrarCurso(curso)
    await expect(restaurarTema(copia)).rejects.toThrow(/curso/)
    expect(await db.temas.count()).toBe(0)
  })
})
