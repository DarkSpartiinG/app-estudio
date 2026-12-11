# Plan de la versión 1: app personal de estudio

Fecha: 27 de noviembre de 2026 · Actualizado: 11 de diciembre de 2026 · Estado: **hitos 5 y 5b publicados en GitHub (3 de diciembre de 2026).** Cambios de interfaz: **etapa 1 publicada y aprobada por Miky en el celular**; el menú y el arrastre de temas también; **la etapa 2 (carpetas) está publicada.** El **rediseño visual, fase 1 (tema oscuro), está publicado**, pero a Miky le pareció tímido. La **fase 1B (luces y cristal)** está publicada en Hoy y en un curso; faltan las demás pantallas, que esperan su visto bueno. Del hito 5 falta probar Groq y Gemini con las claves de Miky. App en https://darkspartiing.github.io/app-estudio/.

---

## 0. Decisiones de Miky (27 de noviembre de 2026)

- **Publicación:** GitHub Pages, cuenta DarkSpartiinG (creada el 27 de noviembre de 2026), repositorio público `app-estudio`.
- **Envío de apuntes a un proveedor gratis:** *pendiente: ¿acepta o no?* Miky no subirá datos personales. *Pendiente: ¿tiene cuenta de Google?*
- **Historial de versiones:** sí, se activa git. Git no está instalado en la laptop; hay que instalarlo primero. Node.js v26 ya está instalado.
- **Tamaño de las fuentes:** varía mucho. Algunos cursos tienen pocas páginas y otros son libros de ciencias de cientos de páginas. Hay muchas fotos: capturas, diapositivas y páginas de libros, no solo apuntes a mano.
- **Diseño pedido para fuentes grandes:**
  - Sacar el texto de los PDF en el propio dispositivo, sin IA.
  - Dividirlo por capítulos o temas, y mandar a la IA solo el fragmento necesario.
  - Procesar las fotos solo cuando Miky lo pida.
  - Mostrar cuántas consultas gratis quedan.
  - Guardar lo ya generado para no repetir consultas.
- **Antes del hito 5:** verificar en las páginas oficiales los límites actuales de Gemini y Groq, estimar el gasto con fuentes de este tamaño y decir si alcanza la capa gratis o qué opciones hay.
- **Resto de preguntas (3 a 10 y 12):** Miky las responde al llegar al hito correspondiente.
- **Hito 0 aprobado (27 de noviembre de 2026).** El diseño visual (colores, íconos, tarjetas, ruta de nodos) se revisa más adelante con Miky; por ahora queda el tema oscuro básico.
- **Proveedor de IA y cuenta de Google:** Miky responde en el hito 5.
- **Hito 1 aprobado (27 de noviembre de 2026):** instalada en Android y abre sin internet.
- **Pruebas en el navegador:** no se usa Claude in Chrome ni el navegador de Miky. Miky prueba en su celular; Claude verifica con la compilación y las pruebas automáticas.

### Decisiones del hito 2 (27 de noviembre de 2026; Miky aceptó todas las recomendaciones)

1. Un curso puede tener **varios tipos de estudio** a la vez (teoría, cálculo, ejercicios).
2. **Dificultad del 1 al 5**, de "muy fácil" a "muy difícil".
3. **Varios exámenes por curso**, cada uno con nombre y fecha. La app usa el más cercano que no haya pasado.
4. Tiempo que se le quiere dar: **horas por semana**.
5. La **meta de recuerdo** (90% por defecto) se cambia dentro de cada curso, no en Ajustes.
6. **Ciclo** opcional por curso (por ejemplo, 2026-2).
7. **Modo mantenimiento manual**, con el botón "Terminar curso". La app lo sugiere cuando pasaron todos los exámenes, y el curso se puede reactivar.
8. Se puede **borrar un curso activo** escribiendo su nombre para confirmar. Los cursos en mantenimiento no se borran.
9. **Importar reemplaza todo**, después de mostrar qué trae el archivo y pedir confirmación.
10. Botón **Compartir** en el celular (Drive, WhatsApp, correo). Chrome para Android no deja compartir archivos .json, así que se comparte como .txt; la app importa los dos.
11. **Aviso suave en Ajustes** si hay cursos y pasaron 7 días o más sin respaldo.
12. Respaldo **"con fuentes" o "sin fuentes"**: el formato del archivo ya lo admite. La opción aparecerá en el hito 4.
13. **Sincronización en la versión 1: solo respaldo por archivo** (responde la pregunta 12 de la sección 3).

**Corrección del hito 2 (27 de noviembre de 2026).** En el celular, después de Exportar quedaba el mensaje rojo "No se pudo crear el respaldo", aunque el archivo sí se descargaba. Qué se corrigió:
- Solo la última acción tocada puede mostrar su mensaje. Antes, una ventana de Compartir que terminaba tarde tapaba con rojo el aviso verde.
- Cada error dice en qué paso falló (descargar, compartir o anotar la fecha) y su motivo real, con el nombre técnico entre paréntesis.
- El respaldo se prepara apenas se abre Ajustes, para que Android abra la ventana de Compartir en el mismo instante del toque.
- La fecha del último respaldo ahora usa la hora de Lima. Antes, un respaldo hecho después de las 7 p. m. aparecía con la fecha del día siguiente.

**Hito 2 aprobado (27 de noviembre de 2026):** respaldo, importación y Compartir funcionan en el celular. Arreglos pequeños posteriores: el nombre del respaldo lleva la hora y los minutos (`respaldo-estudio-2026-11-27-0921.txt`); la sección del formulario se llama "Fechas de examen"; cada examen es un bloque (nombre y ✕ arriba, fecha abajo a todo el ancho), para que la fecha no corte el año ni se monte sobre otra fila.

### Decisiones del hito 3: motor de repaso (27 de noviembre de 2026; Miky aceptó todas las recomendaciones)

Todas las reglas están juntas en `src/motor/reglas.ts`.

1. **Atraso:** 3 días completos sin estudiar (responde la pregunta 5 de la sección 3).
2. **Plan reducido:** el día que vuelves, solo los repasos más débiles, hasta la mitad del tope. El resto se reparte en los 5 días siguientes, y la memoria no recibe ningún castigo extra.
3. **Tope diario en minutos:** 20 por defecto, se cambia en Ajustes (de 5 a 180). Estimación por repaso: pregunta 1 min, explicación 3, ejercicio 5, relacionar 3.
4. **Prioridad:** primero lo que menos recuerdas hoy; si empatan, el curso con examen más cercano. Lo que no entra se mueve a los días siguientes sin pasar del tope de cada día, y su memoria no cambia.
5. **Cerca del examen:** desde 14 días antes la meta sube poco a poco del 90% al 95% (responde la pregunta 7 de la sección 3). Si un repaso cayera el día del examen o después, se adelanta a 1–3 días antes.
6. **Mantenimiento:** meta del 80% y al menos 30 días entre repasos.
7. **Máximo entre repasos:** 6 meses (182 días).
8. **Calificación:** correcta = "bien", incorrecta = "olvidado". Tras acertar se puede afinar con "me costó" o "muy fácil".
9. **Fallo en la sesión:** la pregunta vuelve una vez al final de esa sesión (solo como práctica, sin cambiar su memoria) y después al día siguiente.
10. **El día de estudio empieza a las 4 a. m.**
11. **Fechas un poco al azar** en los repasos lejanos, siempre iguales para la misma pregunta.
12. **Avance:** promedio de cuánto recuerdas hoy cada pregunta; las que nunca repasaste cuentan como 0. Los estados son: nuevo, en repaso, dominado (todo repasado, por encima de la meta y con todos los próximos repasos a 3 semanas o más) y se enfría (algo ya debía repasarse y no se hizo). Responde la pregunta 10 de la sección 3.

**Decisiones técnicas del hito 3:**
- Se usa `ts-fsrs` 6.0.1 (licencia MIT) con el modelo **FSRS-6** y sus parámetros estándar. No se usa el FSRS-7, que es el modelo nuevo por defecto de la librería: el FSRS-6 programa por días completos, como se decidió en la regla 9, y lleva años probado. Como cada intento guarda la memoria de antes y de después, se podrá cambiar de modelo más adelante.
- `ts-fsrs` 6 pide Node.js 24: la publicación en GitHub ahora construye con Node.js 24.
- Solo se puede corregir la última nota de cada pregunta. Al corregirla, se rehace la memoria desde antes de ese intento.
- Al borrar un curso activo se borran también sus preguntas e intentos.

**Hito 3 aprobado (27 de noviembre de 2026).** Dos detalles quedan como están: el tope se detiene en el primer repaso que no entra (no busca uno más corto) y, tras un atraso, el segundo día ya va con el tope completo. Lo del atraso se revisa en el hito 7.

### Cambio de orden: hito 4 en dos partes (27 de noviembre de 2026)

Miky preguntó si convenía adelantar una sesión simple para empezar a usar la app antes de la IA. Claude recomendó que sí y lo hizo así:
- **Hito 4a:** temario manual (crear, renombrar, ordenar, unir, dividir, borrar, enfoque por tema), preguntas escritas a mano y repaso diario simple (pregunta → respondes de memoria → "Mostrar respuesta" → te calificas). Es la primera versión de la sesión del hito 6.
- **Hito 4b:** subir PDF e imágenes, y sacar y dividir el texto de los PDF por capítulos.
- El resto del plan sigue igual (4.5, 5, 6...).

Por qué: la necesidad número 1 es arrancar sin fricción; el motor ya está listo; el historial real empieza a acumularse antes; y nada se tira después, porque el temario manual ya era del hito 4 y el hito 6 se construye encima.

### Decisiones del hito 5: capa de IA (27 de noviembre de 2026)

Miky aceptó las recomendaciones 1 a 8 del hito 4.5, con estos cambios:
- **Capa de IA intercambiable:** en Ajustes se elige el proveedor (Groq, Gemini o Claude Haiku 5.5) y se puede cambiar cuando quiera.
- **Por defecto, el más barato que funcione bien:** primero lo gratis y después el de pago más barato. "Funciona bien" significa que pasó una prueba de calidad: 3 preguntas sobre un texto corto, que Miky aprueba o rechaza.
- **Gasto estimado en soles,** por día y por mes, con tipo de cambio editable (3,40 por defecto). Hay un aviso antes de la primera consulta pagada de cada día y topes de gasto. Los topes por defecto los puso Claude: S/ 1 por día y S/ 5 por mes; se cambian en Ajustes.
- **Las cuentas y claves las crea Miky** cuando lleguemos a probar, y manda las capturas de los límites.

**Hecho sin claves (parte 1):**
- Conectores de Groq (llamada directa, compatible con OpenAI), Gemini (llamada directa) y Claude (SDK oficial `@anthropic-ai/sdk` 1.8.0, Apache-2.0, fijada a esa versión porque tenía 17 días; desde el navegador, con esfuerzo "low").
- Reglas para elegir proveedor y para gastar.
- Gasto estimado y topes.
- Preguntas "por revisar", con su fuente y páginas, que no entran al repaso hasta aprobarlas.
- Lo ya generado queda registrado y no se repite sin querer.
- Pantallas de Ajustes, Crear preguntas con IA y Por revisar.
- 40 pruebas nuevas, sin llamar a internet.

**Seguridad:** las claves se guardan solo en el dispositivo, en la tabla `proveedores`, que no entra en el respaldo (hay una prueba que lo verifica). Al pedir preguntas, el texto de las fuentes se le entrega a la IA como material de estudio, no como instrucciones.

**Falta, con las claves de Miky (parte 2):**
1. Comprobar que Groq y Gemini aceptan llamadas directas desde la app.
2. Hacer la prueba de calidad de cada proveedor.
3. Generar preguntas reales.
4. Cargar en la app los límites gratis que se vean en las capturas.

**Todavía no:** preguntas desde fotos (necesita Gemini o Claude con clave), calificar explicaciones (hito 6) y el tutor (hito 8). Gemini 4 Hydrogen no se ofrece por ahora, porque no encontré su precio de pago.

### Hito 5b: diapositivas con imágenes, índice por IA y preguntas de comprensión (3 de diciembre de 2026)

Problema que vio Miky con un PDF de 62 diapositivas: preguntas literales, la IA ve cada diapositiva suelta, "Crear temas desde los capítulos" crea temas de portadas, y muchas páginas solo tienen el título como texto (el contenido está en imágenes).

Decisiones de Miky:
1. Plan en 4 pasos aprobado: (1) leer con IA las páginas con poco texto; (2) la IA propone un índice de temas con todo el documento y Miky lo aprueba; (3) preguntas por tema con el documento completo de contexto (o un resumen en libros grandes) y que exijan razonar, aplicar y relacionar; (4) guardar todo para no pagar dos veces.
2. Las imágenes las lee **Claude Haiku 5.5**.
3. Antes de gastar, la lista de páginas con poco texto con **todas marcadas**; Miky desmarca las que no quiere. La app cuenta sola cuántas son y calcula el costo con esas páginas.
4. Índice por IA solo hasta unas 150 páginas; los libros grandes siguen con los capítulos del PDF.
5. Se borran solo las preguntas "por revisar" que ya existen; las aprobadas no se tocan.

**Parte 1, hecha y publicada:** "Páginas con poco texto" en la pantalla de cada PDF.
- Poco texto = menos de 150 letras sin contar la primera línea (el título).
- Las páginas se dibujan como imagen en el celular (lado mayor 1280 px, unos 1229 tokens en 16:9). Las que están casi en blanco se descartan gratis.
- Lista con miniaturas, todas marcadas; las desmarcadas quedan "omitidas" y usan solo su texto del PDF. Se revisan de a 60.
- Costo estimado y máximo, con las medidas reales de cada imagen, comparado con los topes del día y del mes. El toque en "Leer" es la aprobación de ese gasto (no cuenta como el "sí" del día para otras consultas) y los topes se revisan antes de cada consulta.
- Claude las lee de 5 en 5 (cada respuesta entra en el límite de 60 s y la consulta queda muy por debajo de 100 mil tokens). Marca como "sin contenido" las portadas y similares. Cada tanda se guarda al llegar; si algo falla, lo leído queda y el resto vuelve a la lista.
- Lo leído se suma al texto de la página: se ve en "Ver el texto" y ya lo usan las preguntas. Las páginas sin contenido no se mandan a la IA.
- Si se usa "Volver a leer el PDF", se pierde lo leído de las imágenes.
- Prueba de Miky en el celular (3 de diciembre de 2026): con un PDF de 62 diapositivas detectó 22 páginas con poco texto, leyó 18 (3 desmarcadas, 1 sin contenido) y costó S/ 0,02.

**Parte 2, hecha y publicada: índice de temas por IA y carpetas.**
- Pedido de Miky: la lista de partes era larga y engorrosa; quiere carpetas cerradas que se abren al tocarlas, con las diapositivas adentro, y una carpeta aparte para las páginas sin contenido u omitidas.
- Tarjeta "Índice de temas con IA" (solo PDF de hasta 150 páginas y menos de 90 mil tokens): primero muestra el costo estimado y el máximo frente a los topes. Si quedan páginas con poco texto sin leer, avisa que conviene leerlas antes. Una sola consulta a Claude Haiku 5.5 con el documento entero (texto del PDF más lo leído de las imágenes; las páginas sin contenido no se mandan).
- La IA devuelve temas con sus rangos de páginas, un resumen de cada tema, un resumen del documento (para las preguntas de la parte 3) y las páginas sin contenido. La respuesta se revisa: páginas inexistentes o repetidas se descartan.
- La propuesta se guarda en la fuente hasta que Miky la apruebe o la descarte (no se paga dos veces). Miky puede cambiar nombres y páginas ("3-10, 15") y desmarcar temas; la app avisa de las páginas que quedan sin tema y no deja una página en dos temas.
- Al aprobar: se crea un tema por cada uno (si ya existe uno con el mismo nombre en el curso, se usa ese), las partes del PDF se reemplazan por las del índice y se borran los registros de "ya generado" de las partes viejas. Las preguntas no se tocan.
- Temas previos sugeridos (pedido de Miky del 3 de diciembre de 2026): la IA puede proponer hasta 4 conocimientos que el documento da por sabidos y no explica, con su motivo y antes de qué tema van. Vienen desmarcados con la etiqueta "💡 Sugerencia de IA · sin páginas en tus fuentes". Si Miky marca uno, se crea vacío, marcado "Sugerido por IA" (en la lista de temas y en su pantalla), justo antes del tema que lo necesita. Los nombres y resúmenes de los demás temas solo describen lo que está en el documento.
- *(Quitado el 10 de diciembre de 2026, ver "Cambios de interfaz".)* "Volver a la división del PDF…" (en la tarjeta del índice, gratis): las partes vuelven a ser las del PDF, sin tema. Conserva lo leído de las imágenes; no borra temas ni preguntas.
- *(Reemplazado el 10 de diciembre de 2026 por la cuadrícula "Diapositivas".)* Carpetas: cada tema (o cada capítulo, en los libros grandes) es una carpeta cerrada con su nombre, cuántas páginas tiene y su tema. Al abrirla se ven las miniaturas de sus páginas (de a 12, dibujadas en el celular) y, al tocar una, la página en grande con su texto. La carpeta aparte "Sin contenido u omitidas" (cerrada, con borde punteado) junta las páginas sin contenido, las omitidas y las que no quedaron en ningún tema.

**Parte 3, hecha y publicada: preguntas de comprensión, con lo añadido por la IA marcado.**
Reglas de Miky (3 de diciembre de 2026): (1) datos, fórmulas y números solo de sus fuentes; si la IA añade alguno, queda marcado; (2) la IA puede usar su conocimiento para explicar el porqué, relacionar diapositivas y crear preguntas de aplicación, pero todo lo que no está en las fuentes se ve marcado "añadido por IA, no está en tus fuentes"; (3) puede sugerir temas previos que faltan, sin páginas. Aceptó las tres recomendaciones: los temas sugeridos se crean vacíos y sus preguntas se piden con un botón aparte y con aviso; la marca sigue visible al repasar; se permiten datos que no están en las fuentes, marcados.
- Instrucciones nuevas: preguntas que exijan entender (por qué, predecir, aplicar con números, comparar, encontrar el error, relacionar), con ejemplos buenos y malos. Al menos 2 de cada 6 son de tipo "relacionar" y guardan todas las páginas que usan. Esfuerzo "medio" en Claude (máximo 6000 tokens de respuesta).
- Contexto: si el documento tiene hasta 60 mil letras (unos 17 mil tokens), va entero y la IA hace preguntas sobre las páginas del tema; si es más largo, va el texto del tema con el resumen del documento y la lista de sus partes.
- La IA encierra lo suyo entre [IA] y [/IA] y lo resume en "agregado_ia". Además, la app revisa cada número de la pregunta y la respuesta: si no aparece en el texto que vio la IA, lo anota como "número que no aparece en tus fuentes (puede ser un cálculo de la IA)". No cuenta los números de 0 a 10 ni las citas de páginas. Puede avisar de más, no de menos.
- En pantalla: etiqueta "⚠ Añadido por IA · no está en tus fuentes", lo añadido resaltado en ámbar con la marca "IA", y los números dudosos en rojo suave. Al revisar se ve además qué dijo la IA que añadió. Al repasar y en la lista de preguntas del tema se sigue viendo la etiqueta y el resaltado.
- Temas sugeridos: botón "Crear preguntas solo con la IA…" con aviso; todas sus preguntas quedan marcadas "💡 Tema sugerido por IA · nada de esto está en tus fuentes".
- Una sola vez al actualizar la app se borran las preguntas de la IA que seguían "por revisar" (y el registro de "ya creadas" de esas partes, para poder crearlas otra vez). Las aprobadas no se tocan.
- Riesgo conocido: con el documento entero, cada consulta pesa unos 17 mil tokens; si la capa gratis de Groq tuviera un límite por minuto bajo, puede rechazarla (la app muestra el error).

### Cambios de interfaz: fuentes y temas por separado (10 de diciembre de 2026)

Miky probó la versión publicada con un PDF de 62 diapositivas y pidió separar lo que **estudia** (los temas) de lo que es solo el **escaneo** (las páginas), y manejar las fuentes como un administrador de archivos. Aceptó las 7 recomendaciones de Claude. Son cambios de estructura: más adelante pasará un rediseño visual completo.

**Etapa 1, publicada y aprobada (10 de diciembre de 2026):**
- **Curso:** arriba una línea con el próximo examen y la preparación; después Fuentes, Temas y, plegado al final, "Datos del curso" (datos, exámenes, editar, terminar y borrar).
- **Fuentes:** rectangulitos iguales, 2 por fila en el celular; "+ Subir PDF o fotos" siempre arriba de la sección; orden por fecha de subida o por nombre (se recuerda en el dispositivo); se ven 6 y un "Ver las N fuentes".
- **Una fuente:** nombre (se puede cambiar), páginas, tamaño y fecha de subida; las dos tarjetas de IA; y el rectangulito "Páginas escaneadas".
- **"Diapositivas":** una sola cuadrícula, 3 por fila en el celular y 4 en pantallas anchas. Cada miniatura se dibuja cuando está por verse. Las páginas sin contenido u omitidas llevan borde punteado y etiqueta. Al tocar una se abre en grande, con su texto y anterior/siguiente.
- **Temas:** sección plegable con filas bajas; se ven 8 y un "Ver los N temas". Las flechas para ordenar pasan a "Organizar". En cada tema se ve de qué fuente y páginas viene, y al tocarlo se abren solo esas páginas.
- **Borrar temas vacíos** (dentro de "Organizar"): lista los temas sin ninguna pregunta, con casillas y confirmación. Vienen marcados solo los que se llaman como una página suelta ("Diapositiva 12"), porque los temas recién creados por el índice también están vacíos. Un tema con preguntas "por revisar" no cuenta como vacío.
- **Revisión del índice:** cada tema plegado (casilla, nombre y páginas); al tocarlo se abre para leer el resumen y corregirlo. Los errores se ven aunque esté cerrado.
- **Capítulos:** en los libros de más de 150 páginas (o con demasiado texto para el índice por IA), un rectangulito aparte para elegir a qué tema va cada capítulo. "Crear temas desde los capítulos" queda solo ahí.
- **Quitado:** "Volver a la división del PDF", porque ya no hay carpetas que cambiar y dejaba los temas sin sus páginas.
- **Error corregido:** las diapositivas 1, 2 y 8 salían con "0 páginas" en la lista principal, porque la app sacaba la página de su carpeta pero dejaba la carpeta vacía. No se había perdido nada.
- **Estilo:** colores, letra, espacios y esquinas son variables (hoy en `src/estilo/tokens.css`); las piezas que se repiten están en `src/piezas/`.

**"Organizar" los temas, publicado y aprobado por Miky en el celular.** Reemplaza las flechas ↑↓. Miky aceptó las 4 recomendaciones:
- Reordenar arrastrando desde ≡ (se guarda al soltar; la lista baja o sube sola cerca del borde).
- Al mantener presionado un tema, o tocar ⋮, se abre un menú: Renombrar, Mover (al principio, al final o después de otro) y Eliminar. Funciona solo dentro de "Organizar".
- Eliminar siempre pide confirmación y muestra cuántas preguntas (aprobadas y por revisar) y repasos se perderían. Después hay 10 segundos para "Deshacer", que devuelve el tema con sus preguntas, su historial, sus páginas y su lugar. Si se cierra la app antes, ya no se puede.
- Mover es solo dentro del mismo curso, porque las fuentes pertenecen a cada curso.
- Sin librerías nuevas.

**Etapa 2, hecha y publicada (11 de diciembre de 2026):**
- Carpetas propias dentro de cada curso, de un solo nivel, arriba de las fuentes sueltas, con su nombre y cuántos archivos tienen. No se puede repetir un nombre dentro del mismo curso.
- Al entrar a una carpeta se ve la misma lista, solo con lo suyo. Lo que se sube ahí queda dentro.
- Mover: con "Mover…" se marcan varias fuentes y se elige a dónde van; también se puede cambiar la carpeta desde cada fuente. Solo dentro del mismo curso.
- Al borrar una carpeta, sus fuentes vuelven al curso con sus páginas y sus temas. Si se borra mientras se sube algo, eso queda suelto en el curso.
- Cada fuente guarda en qué carpeta está; si esa carpeta no existe, se muestra suelta: ninguna fuente puede quedar escondida.
- Las carpetas entran en los dos respaldos (con y sin fuentes). Los respaldos anteriores se importan igual, sin carpetas.

**Límite conocido:** en un PDF pequeño, la única forma de asignar páginas a un tema es el índice por IA (los capítulos a mano quedaron solo para libros grandes).

### Rediseño visual, fase 1: tema oscuro con efecto glass (11 de diciembre de 2026; publicado)

Solo estilo, a partir de una imagen de Miky (no está en el repositorio). No cambian los datos, el motor, la IA ni el lugar de cada cosa.
- **Un solo lugar para el estilo:** `src/estilo/tokens.css` (colores, letra en 5 tamaños, espacios, esquinas). Para el tema claro se copia el bloque "Tema oscuro" con otros valores. El color de fondo se repite en `index.html` y `vite.config.ts`; una prueba avisa si no coinciden.
- **Color:** fondo casi negro y un solo acento rojo. El relleno rojo es solo para la acción principal; borrar va con borde, papelera y tono salmón, siempre con confirmación (se agregó a "Quitar este proveedor" y a "Descartar" una pregunta). Los botones que gastan usan el estilo principal, ya no el de borrar.
- **Glass:** el desenfoque está solo en la barra de abajo, los avisos y los menús que se abren encima. Si el celular no lo soporta, el fondo es casi sólido.
- **Piezas:** `src/piezas/Estado.tsx` (círculo de progreso y etiquetas) e `src/piezas/Icono.tsx` (íconos de línea propios, en lugar de emojis).
- **Círculos** en Preparación y en cada tema, vacíos si todavía no hay repasos. La barra queda solo para el avance al subir un PDF.
- **Etiquetas:** Nuevo gris, En repaso blanco, Dominado verde, Se enfría y Por revisar ámbar.
- **Páginas de PDF:** las miniaturas se ven con 20 % menos de brillo y la página en grande con 9 % menos, sin cambiar los colores; "Ver colores originales" lo quita. "Abrir el PDF" lo abre el visor del celular, fuera de la app: ahí no se puede aplicar.
- **Lectura:** `src/estilo/estilo.test.ts` falla si un texto queda con contraste menor a 4,5 o si aparece un color fuera de `tokens.css`.
- **En espera:** monedas, "AI Insight", foto y etiqueta UNI, micrófono, Agenda con calendario, pantalla y botón central del Tutor, esfera animada, tema claro. El ícono de la app sigue con los colores anteriores.

### Rediseño visual, fase 1B: luces y cristal (11 de diciembre de 2026; publicada solo en Hoy y un curso)

- **Luces de fondo** rojas y azules, fijas, hechas con degradados. El azul es solo luz; el rojo sigue siendo el único acento.
- **Cristal:** degradado translúcido, filo de arriba claro y sombra, sin desenfoque. El desenfoque real queda en la barra, los avisos, los menús y las dos tarjetas grandes de Hoy; su nivel es una sola variable (`--nivel-desenfoque` en `tokens.css`; 0px lo apaga).
- **Botones:** el principal con brillo rojo; los secundarios oscuros; las acciones menores (Nueva carpeta, Mover, ordenar, Organizar) sin fondo ni contorno.
- **Letra:** títulos de hasta 42 px y delgados; el cuerpo, algo más pequeño.
- **Hoy:** dos tarjetas (repaso, con círculo de avance del día, y "Aprender algo nuevo") y atajos a los 3 cursos activos con examen más cercano. Corregido "unos 1 minutos" (`src/piezas/textos.ts`).
- **Curso:** botón redondo para volver, círculo grande de preparación, íconos en recuadros de cristal y explicaciones largas en "Más información". Los costos nunca van plegados.
- **Contraste:** medido en los píxeles de las capturas (mínimo 5,0 en Hoy y 6,1 en un curso) y en `estilo.test.ts` sobre la zona más iluminada.
- **Las demás pantallas** heredan el fondo, las tarjetas y los botones, pero todavía no se rediseñan.
- **Capturas:** Claude usa un navegador aparte, sin ventana y con datos inventados, fuera del proyecto. No toca el de Miky.

**Falta (no empezar sin el visto bueno de Miky):**
- [ ] Cursos: un solo panel con filas, como "Tus cursos" en Hoy.
- [ ] Una carpeta: botón redondo para volver.
- [ ] Una fuente: botón redondo para volver, menos texto a la vista ("Más información") y "Abrir el PDF" más discreto. Los costos siguen siempre visibles. Corregir "PDF de 1 páginas".
- [ ] Diapositivas y página en grande.
- [ ] Capítulos.
- [ ] Un tema y sus preguntas.
- [ ] Repaso.
- [ ] Ajustes.
- [ ] Formulario de curso.
- [ ] Tutor y Agenda: solo heredan el estilo; su contenido sigue en espera.

**Pregunta pendiente para Miky:** ¿el ícono de la app pasa de azul a rojo?

### Hito 4.5: informe de proveedores de IA (27 de noviembre de 2026)

Fuentes oficiales consultadas: documentación de la API de Gemini (ai.google.dev, que ahora redirige a aistudio.google.com/docs: límites, precios, condiciones vigentes desde el 23 de marzo de 2026, modelos y países) y de Groq (console.groq.com/docs: límites, modelos, imágenes, "Your Data" y el contrato de servicio modificado el 22 de junio de 2026).

**Lo más importante: ninguno publica los números exactos de su capa gratis en la documentación.** Los dos dicen que se ven dentro de la consola de cada cuenta (Google AI Studio y la página de límites de Groq). Las cifras de blogs que se citaron en la sección 2 no están confirmadas.

| | Google Gemini (gratis) | Groq (gratis) |
|---|---|---|
| Modelos gratis actuales | `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite` | `openai/gpt-oss-120b`, `openai/gpt-oss-20b` (y `qwen/qwen3.8-27b`, en prueba) |
| Límites gratis | Solo se ven en AI Studio. Se reinician a medianoche de California (2 a. m. o 3 a. m. en Lima) | Solo se ven en la consola. La tabla de la documentación (8K tokens por minuto, 200K por día, 1K consultas por día) dice ser del plan de pago y no coincide con la página de modelos |
| Cuánto texto entra de una vez | 1 millón de tokens (Hydrogen): un capítulo entero entra | 131 mil tokens: entra una sección, y a veces un capítulo |
| Fotos | Sí (Hydrogen acepta imágenes y PDF) | Solo `qwen3.8-27b`, en prueba, con un máximo de 3 imágenes por consulta |
| ¿Usa lo que envías? | **Sí, en la capa gratis:** lo usa para mejorar sus productos y lo pueden leer personas. Pide no enviar información sensible ni personal. Pagando, deja de usarlo | **No:** su contrato dice que no puede usar tus textos para entrenar modelos. Por defecto no guarda lo que envías; solo puede guardarlo hasta 30 días si investiga fallas o abusos. Se puede desactivar del todo ("Zero Data Retention") |
| Condiciones | Hay que tener 18 años o más; dice ser "para desarrolladores con fines profesionales o comerciales, no para consumidores"; Perú está en la lista de países | No encontré restricciones parecidas en lo que leí |
| Si se acaba lo gratis (por millón de tokens) | `gemini-3.5-flash-lite`: US$ 0,30 de entrada y 2,50 de salida | `gpt-oss-20b`: US$ 0,075 y 0,30 · `gpt-oss-120b`: US$ 0,15 y 0,60 |
| Llamar desde la app (sin servidor) | La guía dice no poner claves dentro del código de apps públicas. En esta app no va en el código: la escribe Miky y se queda en su dispositivo. No encontré nada sobre llamar desde el navegador: hay que probarlo con una clave real | No encontré nada: hay que probarlo con una clave real |

**Estimación con los libros de prueba** (unos 1200 páginas y 3,8 millones de letras cada uno, que son aproximadamente 1 millón de tokens):
- Preguntas para **un libro entero**, sección por sección (unas 200 consultas): alrededor de 1,1 millones de tokens de entrada y 0,3 de salida. Si hubiera que pagar, saldría unos **US$ 0,35 con Groq** (`gpt-oss-120b`) o **US$ 1,10 con Gemini Flash-Lite**.
- **Un día normal** (preguntas de 1 a 2 temas, calificar unas 10 explicaciones y unas 15 preguntas al tutor): de 30 a 40 consultas y de 200 mil a 250 mil tokens. Ojo: si la capa gratis de Groq fuera de 200 mil tokens por día y por modelo, un día intenso llegaría justo; se puede repartir entre sus dos modelos.

**Recomendación de Claude:** **Groq como proveedor principal**, para todo lo que es texto: generar preguntas, calificar explicaciones y el tutor. **Gemini solo para las fotos y los PDF escaneados**, cuando Miky lo pida. Motivos:
1. La app ya saca el texto de los PDF digitales, así que no hace falta que la IA lea PDF.
2. Groq no usa los textos para entrenar; la capa gratis de Gemini sí, y además pueden leerlos personas.
3. Si se acaba lo gratis, Groq cuesta unos centavos de dólar por libro.

La decisión final sobre si alcanza la capa gratis depende de los números que Miky vea en su consola.

### Decisiones del hito 4b: fuentes (27 de noviembre de 2026; Miky aceptó las recomendaciones 1 a 4)

1. **Fotos reducidas:** el lado más largo queda en 2000 píxeles como máximo, en JPEG con calidad 0,85. Si así no se achica, se guarda la original.
2. **Botón "Crear temas desde los capítulos":** vienen marcados los que parecen capítulos (los que empiezan con un número o con "Capítulo N") y Miky elige cuáles crear.
3. **Preguntas de la IA (hito 5):** entran como "por revisar" y solo pasan al repaso cuando Miky las aprueba. Cada pregunta guardará de qué parte (y de qué páginas) salió, para citar la fuente.
4. **Respaldo:** por defecto **sin fuentes**. La casilla "Incluir PDF y fotos" agrega los archivos y el texto de cada página; en ese caso solo se puede Exportar, porque Android no deja compartir archivos de más de 50 MB. Un respaldo sin fuentes conserva las partes y sus temas, y las fuentes quedan "sin archivo".
5. **Los PDF de Miky son digitales.** Se probó con 2 libros reales de unas 1200 páginas cada uno, que quedan fuera del repositorio y nunca se suben:
   - el que trae índice quedó en 49 partes y 496 secciones, en unos 5 segundos en la laptop;
   - el que no trae índice quedó en 25 capítulos y 194 secciones, detectados por el número enorme de capítulo y los títulos "N.M", en unos 9 segundos.
   En el celular será más lento (se muestra el avance página por página).
6. **Privacidad del repositorio:** `*.pdf` está en `.gitignore`. Las pruebas automáticas usan datos inventados, nunca contenido de los libros de Miky.

**Cómo se guarda (pensado para el hito 5):** cada fuente tiene su archivo en una tabla aparte, el texto de cada página, y sus partes (capítulos con sus secciones) con su rango de páginas y los temas asignados. En el hito 5, al pedir preguntas de un tema, la app junta el texto de las partes de ese tema y manda solo eso a la IA.

**Límites conocidos:** el último capítulo de un libro sin índice incluye los apéndices; algunas palabras partidas por la letra unida "fi" se corrigen solas, pero puede quedar alguna; "Abrir el PDF" depende de que Android sepa abrir el archivo desde la app.

**Segunda corrección: Compartir daba NotAllowedError en Android (27 de noviembre de 2026).** Causa confirmada en el código de Chrome (ShareServiceImpl.java en Android y share_service_impl.cc en la laptop): Chrome solo deja compartir algunos tipos de archivo y .json no está entre ellos. Además, `canShare()` no revisa el tipo: dice "sí" a un .json y después la ventana de compartir lo rechaza con NotAllowedError ("Permission denied"). La app confiaba en esa respuesta y mandaba el .json. Ahora siempre comparte el respaldo como **.txt con tipo text/plain**, que está permitido. Por dentro es el mismo respaldo, y la app lo importa igual.

---

## 1. Lo que entendí de SPEC.md (5 líneas)

1. Quieres una app que cada día te diga qué estudiar y te dé un primer paso pequeño, para que no tengas que decidir nada y no te trabes por miedo o aburrimiento.
2. Preparas cada curso una sola vez: subes tus fuentes, la IA propone un temario y tú lo editas. Después repites un ciclo diario: repaso corto de todos los cursos, estudio guiado de 2 cursos principales y una mini prueba sin mirar.
3. El resultado de la mini prueba hace dos cosas: decide cuándo vuelves a repasar cada tema (con el método FSRS) y te da tu tiempo de ocio con un temporizador.
4. La IA hace de tutor (responde citando tus fuentes y tiene un modo de preguntas guiadas) y de agente (crea preguntas, califica tus explicaciones y arma el plan). Tú puedes corregir sus notas.
5. Todo queda guardado en tu celular o laptop y funciona sin internet, salvo la IA. Tu avance se mide por lo que recuerdas hoy, no por las tareas que marcaste.

---

## 2. Lo que encontré al revisar

Esto es solo un primer vistazo. Antes de elegir proveedor lo confirmo en las páginas oficiales.

**Librería `ts-fsrs`:** su licencia es MIT, así que la podemos usar sin problema. La versión más nueva que vi es la 5.4.1 y necesita Node.js 20 o más. Node.js es un programa que vas a instalar en tu laptop para construir la app. Confirmo la versión exacta cuando la instale.

**Proveedores de IA gratis.** Las cifras vienen de blogs y no de las páginas oficiales, así que no son definitivas:

| Proveedor | Límite gratis reportado | Lee PDF e imágenes | Lo malo |
|---|---|---|---|
| **Google Gemini** | Bajó mucho en 2026: unas 20 consultas al día en el modelo "Flash" y unas 500 en el "Flash-Lite" | Sí, directamente | En la capa gratis, Google puede usar lo que envías para mejorar sus productos |
| **Groq** | Unas 1.000 consultas al día por modelo | No (solo texto) | Las imágenes de tus apuntes tendrían que pasar a texto antes |
| **OpenRouter** | 50 al día (1.000 si compras una vez 10 dólares de crédito) | Depende del modelo | La lista de modelos gratis cambia seguido |
| **Mistral** | Información contradictoria | — | Lo descarto hasta poder confirmarlo |

**Lo que te recomiendo por ahora:** usar Gemini Flash-Lite como proveedor principal, porque lee directamente tus PDF y fotos de apuntes, y dejar Groq como respaldo para el chat del tutor. Como la app permite cambiar de proveedor, puedes pasar de uno a otro desde Ajustes.

Además, la app se va a cuidar de no gastar consultas de más. Va a generar muchas preguntas de una sola vez y guardarlas, y el reparto de cursos de cada día lo va a calcular la propia app, sin IA (ver la pregunta 6).

---

## 3. Preguntas (de más a menos importante)

1. **¿Cómo llega la app a tu celular?** Para instalarla en Android, la app tiene que estar publicada en internet en una dirección segura (https). Lo más simple y gratis es GitHub Pages. Para eso necesitas una cuenta de GitHub, que también es gratis. Se publica solo el programa: tus datos se quedan en tus dispositivos. ¿Te parece bien, o prefieres otra opción?
2. **¿Aceptas que tus apuntes se envíen a un proveedor gratis que puede usarlos para entrenar su IA?** Si no lo aceptas, hay que buscar un proveedor de pago o uno que no los use. Y aparte: ¿tienes cuenta de Google, para sacar la clave de Gemini?
3. **¿Cómo son tus fuentes?** Más o menos cuántas páginas de PDF tiene un curso y si hay muchas fotos de apuntes escritos a mano. Esto define si nos alcanza la capa gratis.
4. **¿Qué necesitas para ganarte el ocio?** ¿Basta con terminar la sesión, o además hay que sacar una nota mínima en la mini prueba (por ejemplo, 60%)?
5. **¿Cuántos días sin estudiar cuentan como "atraso"?** Te propongo 3 días. Desde ahí la app arma un plan reducido en vez de mostrarte una pila de repasos.
6. **¿Puede la app calcular sola cuáles son los 2 cursos del día?** La especificación dice que lo hace la IA. Yo propongo que la app lo calcule con una fórmula fija: fecha de examen, temas débiles, dificultad y el tiempo que quieres darle. Así funciona sin internet y sin gastar consultas, y la IA solo te explica por qué eligió esos cursos. ¿Estás de acuerdo?
7. **¿Qué pasa cerca de un examen?** Te propongo que desde 14 días antes la meta de recuerdo de ese curso suba poco a poco del 90% al 95%. ¿Te parece?
8. **¿Qué días tienes carga pesada?** ¿Los marcas tú por día de la semana (por ejemplo, lunes y miércoles pesados)?
9. **¿Confirmas el tono de la IA?** El propuesto es "directo y cercano, exigente sin regañar".
10. **¿Cómo se calcula tu avance en un tema?** Propongo esto: cada pregunta y ejercicio lleva su propio registro de memoria. El porcentaje de un tema es cuánto recuerdas hoy, en promedio, de sus preguntas. Mientras no tenga preguntas, el tema cuenta como "nuevo". ¿Lo entiendes así?
11. **¿Activamos el historial de versiones?** Es una herramienta llamada git: guarda una copia de cada cambio en tu laptop, para volver atrás si algo se rompe. No sube nada a internet si no lo pedimos. Te recomiendo activarla.
12. **Sincronizar celular y laptop:** en la versión 1 solo habrá respaldo por archivo (exportas en uno e importas en el otro). Las opciones en la nube te las presento por separado más adelante, sin hacer nada. ¿De acuerdo?

**Para empezar el hito 0 basta con que respondas las preguntas 1, 2 y 11.** Las demás pueden esperar al hito en que se usan.

---

## 4. Plan por hitos

### Herramientas propuestas y por qué

- **React + TypeScript + Vite:** la base para construir las pantallas. Es muy usada, tiene mucha documentación y avisa de errores antes de que lleguen a la app.
- **vite-plugin-pwa:** hace que la app se pueda instalar y funcione sin internet.
- **Dexie:** facilita guardar los datos en el navegador (IndexedDB) y exportarlos o importarlos en un archivo.
- **ts-fsrs:** el motor de repaso que ya decidiste.
- **pdf.js:** saca el texto de tus PDF dentro de tu dispositivo, así la IA recibe menos datos.
- **Vitest:** para las pruebas automáticas del motor.
- **Node.js:** lo instalas una sola vez en tu laptop para construir la app. Te guío paso a paso.

### Cómo se organiza el código

- Las pantallas (Hoy, Cursos, Curso, Sesión, Tutor, Agenda, Ajustes) van separadas de la lógica.
- La lógica son el motor de repaso, el plan del día, la agenda y el archivo .ics.
- Aparte va la "capa de IA", con un conector por proveedor, y aparte el guardado de datos.

### Hitos, en orden

Después de cada uno te explico cómo probarlo y espero tu visto bueno.

| # | Hito | Qué podrás probar |
|---|---|---|
| 0 | Preparación: instalar Node, crear el proyecto, tema oscuro y las 7 pantallas vacías con su menú | Abrir la app en tu laptop y moverte entre pantallas |
| 1 | Publicarla e instalarla en el celular (según lo que respondas en la pregunta 1) | Instalarla en tu Android y abrirla sin internet |
| 2 | Cursos y ajustes: crear y editar cursos, modo mantenimiento, exportar e importar respaldo. **Aprobado** | Crear un curso, exportarlo y recuperarlo |
| 3 | Motor de repaso con sus pruebas automáticas: tema nuevo, repaso bien y mal respondido, atraso de varios días, tope diario, mantenimiento y meta por curso. **Aprobado**: 78 pruebas en verde y el tope diario en Ajustes | Ver las pruebas pasar en verde |
| 4a | Temario manual (crear, renombrar, ordenar, unir, dividir, borrar), enfoque por tema, preguntas escritas a mano y repaso diario simple (Hoy → Repasar; tema → Estudiar), con preparación por curso y estado por tema. **Aprobado**: 96 pruebas en verde | Escribir preguntas en un tema, estudiarlas y verlas volver en el repaso |
| 4b | Fuentes: subir PDF y fotos por curso; texto de los PDF sacado en el dispositivo (pdf.js) y dividido en partes (índice del PDF, títulos detectados o bloques de 10 páginas); partes asignables a temas; crear temas desde los capítulos; fotos reducidas; PDF escaneados detectados; respaldo con o sin fuentes. **Hecho** (falta el visto bueno): 125 pruebas en verde. La ruta de nodos con su diseño queda para la revisión de diseño | Subir un libro grande y ver sus capítulos separados |
| 4.5 | Verificación (sin código): límites oficiales actuales de Gemini y Groq, estimación de consultas con tus fuentes reales, y recomendación de si alcanza la capa gratis | Leer el informe y decidir el proveedor |
| 5 | Capa de IA: tu clave en Ajustes, aviso de privacidad, temario propuesto por la IA, generar y guardar preguntas; se envía solo el fragmento necesario; fotos procesadas solo cuando lo pides; contador de consultas gratis restantes; lo generado se guarda y no se repite; avisos de límite de uso | La IA propone tu temario y crea preguntas sin gastar de más |
| 6 | Sesión guiada: los 5 bloques con temporizador, explicar con tus palabras, calificación de la IA que puedes corregir, registro de errores, mini prueba | Hacer una sesión completa |
| 7 | Pantalla Hoy: cola de repaso de todos los cursos con tope, los 2 cursos del día, primer paso pequeño, racha, plan reducido si te atrasas | Abrir la app y empezar en menos de 1 minuto |
| 8 | Tutor: chat que cita tus fuentes, explicar de nuevo o a otro nivel, modo socrático por tema | Hacerle preguntas sobre tus apuntes |
| 9 | Agenda: horario de clases, horas por día, plan de la semana, exportar .ics | Importar el archivo a Google Calendar |
| 10 | Premio de ocio: temporizador con aviso al terminar | Ganar ocio y que la app te avise cuando se acaba |
| 11 | Cierre: revisar que todo funcione sin internet, el README en español y repasar los 6 criterios de éxito contigo | La versión 1 completa en tu celular y tu laptop |

No voy a agregar nada de la V2 o la V3. Si se me ocurre algo útil fuera del alcance, primero te lo propongo.

---

## Fuentes de la revisión

- [ts-fsrs en GitHub](https://github.com/remnoteio/ts-fsrs) · [ts-fsrs en npm](https://npmjs.com/package/ts-fsrs) · [README de ts-fsrs 5.4.1](https://cdn.jsdelivr.net/npm/ts-fsrs@5.4.1/README.md) · [Snyk: ts-fsrs](https://security.snyk.io/package/npm/ts-fsrs/5.4.0)
- [Límites gratuitos de Gemini (aifreeapi)](https://www.aifreeapi.com/en/posts/google-gemini-api-free-tier) · [Gemini: 20 consultas al día (imisofts)](https://imisofts.com/blog/gemini-api-free-tier-limits/) · [Gemini en 2026 (klymentiev)](https://klymentiev.com/blog/gemini-api-free-tier)
- [Comparativa de OpenRouter](https://openrouter.ai/blog/tutorials/free-llm-apis-compared/) · [Capas gratuitas en octubre de 2026 (DEV)](https://dev.to/tariqnasser/free-llm-api-tiers-in-october-2026-whats-left-and-how-i-chain-them-227l) · [Límites en noviembre de 2026 (plugsky)](https://plugsky.com/free-llm-api) · [Capas gratuitas (gravity.fast)](https://gravity.fast/data/free-llm-api-tiers/)
