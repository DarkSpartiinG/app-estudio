# Especificación: herramienta personal de estudio

Autor: Miky · Fecha: 27 de noviembre de 2026

## Necesidad

Miky necesita una herramienta personal que le diga cada día qué estudiar y por dónde empezar, reparta su tiempo entre 6 o 7 cursos y le haga recordar a largo plazo lo que estudia, porque hoy estudia a medias, se distrae y olvida lo visto entre ciclos.

Contexto: estudiante de la UNI, con cursos de carga mixta (teoría, cálculo, ejercicios). Usa IA (NotebookLM) para resumir y hacer tarjetas, pero ese estudio es pasivo: aprende poco y olvida pronto. En un curso reciente, el miedo, el aburrimiento y no saber por dónde empezar lo llevaron a estudiar a medias. Se distrae con juegos, series, videos y películas.

Necesidades, en orden de prioridad:

1. **Arrancar sin fricción.** Un primer paso pequeño y claro cada día, sin decidir desde cero qué estudiar.
2. **Retener a largo plazo y entender mejor.** Recordar activamente y explicar con sus palabras, no releer ni resumir. Mejorar su capacidad de abstracción.
3. **Repartir el tiempo entre cursos.** Que la herramienta elija qué cursos y temas tocan cada día según exámenes, atraso y dificultad.
4. **Recuperarse cuando se atrasa.** Que un atraso no se acumule ni lleve a abandonar.
5. **Distracciones acotadas.** Un tiempo de ocio fijado por él, ganado al terminar la sesión.
6. **Ver su avance real,** medido por lo que recuerda y no por lo que completó.
7. **Mantener vivos los cursos pasados.** Que lo aprendido en un ciclo esté disponible en el siguiente, con repaso mínimo y mapa de prerrequisitos.
8. **Un solo lugar, en cel y laptop, con y sin internet.**

## Alcance

La versión 1 incluye el ciclo completo de estudio, repaso adaptativo e IA; el panel detallado, la conexión directa con Google Drive y Google Calendar quedan para fases posteriores.

| Fase | Incluye | Queda fuera |
| --- | --- | --- |
| V1 | Subida manual de fuentes; temario editable con enfoque por tema; sesión guiada; repaso espaciado adaptativo; IA como tutor y agente; premio de ocio con temporizador; agenda exportable (.ics); resumen básico de qué toca y qué está atrasado; funcionamiento en cel y laptop, con y sin internet | Panel de avance detallado; juegos o duelos; bloqueo de otras apps |
| V2 | Panel de avance completo por curso y tema; mapa de prerrequisitos entre cursos; diagnóstico al empezar un curso; conexión directa con Google Calendar (escribir y leer horarios ocupados) | Compartir con otras personas |
| V3 | Carga de fuentes desde Google Drive; ajuste personalizado de parámetros del repaso con el historial acumulado | Retos entre usuarios |

## Flujo principal

Miky prepara cada curso una sola vez y luego repite un ciclo diario de agenda, repaso, estudio nuevo y mini prueba, cuyo resultado reajusta el día siguiente.

Preparación del curso (una vez por curso):

1. Subir fuentes (PDF e imágenes).
2. Temario editable, con enfoque por tema.
3. El temario alimenta la agenda del día.

Ciclo diario (se repite):

1. Agenda del día (2 cursos principales).
2. Repaso corto (todos los cursos).
3. Estudio nuevo (sesión guiada).
4. Mini prueba, sin mirar.
5. El resultado de la mini prueba va a dos lugares: al premio de ocio (tiempo que Miky fija) y al motor de repaso, que ajusta los intervalos.
6. El motor de repaso reprograma y alimenta la agenda de mañana, que vuelve al paso 1.

## Funcionalidades por módulo

La herramienta se compone de siete módulos; los cuatro primeros son el núcleo y los otros tres lo completan.

**1. Cursos y biblioteca de fuentes**

- Crear un curso con nombre, tipo de estudio (teoría, cálculo, ejercicios), dificultad percibida, fecha de examen y tiempo que quiere dedicarle.
- Subir fuentes manualmente: PDF, texto, diapositivas e imágenes de apuntes. Guardarlas por curso.
- Los cursos terminados pasan a modo mantenimiento y no se borran.

**2. Temario**

- La IA propone un temario a partir de las fuentes. Miky puede editarlo: renombrar, ordenar, unir, dividir o borrar temas.
- Cada tema tiene un enfoque elegible antes de empezar: entender el concepto, practicar ejercicios, memorizar fórmulas o definiciones, o preparar examen.

**3. Sesión guiada**

- Secuencia fija: calentamiento de recordar lo anterior, estudio del tema nuevo, explicar con sus palabras, ejercicio sin ver la solución, cierre con mini prueba.
- Temporizador por bloque. El primer paso del día es pequeño (por ejemplo, 10 minutos).

**4. Repaso espaciado adaptativo**

- Cola diaria de repasos vencidos, mezclada entre cursos, con tope de carga.
- Actividades de repaso: preguntas, explicación abierta, ejercicio, relacionar con otro tema.
- Detalle del motor en la sección siguiente.

**5. IA integrada** (tutor y agente; ver su sección)

**6. Premio de ocio**

- Miky fija cuánto ocio gana por sesión completada (por ejemplo, 30 minutos de series o juegos). Al terminar la sesión se activa un temporizador de premio y la app avisa cuando se acaba.

**7. Resumen de avance (V1) y panel (V2)**

- V1: qué toca hoy, qué está atrasado y racha de días.
- V2: dominio por tema y curso, temas débiles, historial de repasos y mapa de prerrequisitos.

## Motor de repaso adaptativo

El motor usa FSRS (Free Spaced Repetition Scheduler), un algoritmo abierto que estima, para cada tema, qué tan estable es el recuerdo y cuándo conviene volver a repasarlo, en lugar de usar intervalos fijos. Claude Code debe usar una implementación existente (por ejemplo la librería `ts-fsrs`) y verificar su documentación y licencia antes de integrarla.

**Reglas**

1. **Unidad de repaso:** cada tema (y, dentro de él, cada pregunta o ejercicio generado) tiene su propio estado de memoria.
2. **Calificación de cada intento:** cuatro niveles (olvidado, difícil, bien, fácil). Las respuestas objetivas (opción múltiple, cálculo con resultado) se califican automáticamente. Las explicaciones abiertas las califica la IA, y Miky puede corregir la nota.
3. **Señales de avance:** el desempeño (cuestionarios, explicaciones, ejercicios) es la señal principal. La actividad (tiempo en la sección, sesiones completadas, constancia) es secundaria y nunca sube el dominio por sí sola.
4. **Retención objetivo por curso:** valor ajustable, con 90% por defecto. Cerca de un examen, el curso sube su objetivo y los repasos se hacen más frecuentes.
5. **Tope de carga diaria:** si los repasos vencidos superan el tiempo disponible, se priorizan los más débiles y el resto se reprograma sin acumularse.
6. **Atrasos:** tras varios días sin estudiar, la app propone un plan de recuperación reducido y no una pila de repasos.
7. **Modo mantenimiento:** los cursos terminados siguen en la cola con intervalos muy largos (semanas o meses).
8. **Arranque en frío:** al principio se usan los parámetros estándar de FSRS; el ajuste personalizado con el historial de Miky queda para la V3.

**Registro de errores.** Cada fallo en una pregunta, ejercicio o explicación se guarda con la respuesta de Miky, la corrección y la fecha. El registro alimenta el repaso: los errores recurrentes de un tema suben su prioridad y la IA genera ejercicios dirigidos a ellos.

**Datos que se guardan por intento:** fecha, tema, tipo de actividad, resultado, nivel de calificación, tiempo de respuesta y si Miky corrigió la nota.

## IA como tutor y agente

La IA va integrada en la app con dos roles: consultor (explica y responde sobre las fuentes de Miky) y agente (ejecuta tareas dentro de la app), con un proveedor de capa gratuita de preferencia.

**Consultor (tutor disponible siempre)**

- Responde dudas usando las fuentes subidas del curso y cita de qué fuente salió la respuesta.
- Explica un tema desde cero, con otra analogía o a otro nivel de dificultad.
- Pide a Miky que explique con sus palabras y le señala lo que falta o está mal.

**Modo socrático (opcional por tema).** En lugar de dar la respuesta, el tutor hace preguntas guiadas para que Miky llegue solo a la idea, y solo explica directamente si Miky se traba o lo pide.

**Agente (actúa dentro de la app)**

- Genera el temario desde las fuentes, para que Miky lo edite.
- Genera preguntas, ejercicios y retos de explicación por tema, según el enfoque elegido.
- Califica explicaciones abiertas (Miky puede corregir la nota).
- Arma el plan del día y la agenda semanal, y los reajusta cuando hay atraso.

**Tono por defecto:** directo y cercano, exigente sin regañar; ajustable en configuración. (Pendiente de confirmación por Miky.)

**Requisitos técnicos**

1. La IA se conecta a través de una capa de proveedor intercambiable, para poder cambiar de servicio sin reescribir la app.
2. El proveedor inicial debe tener capa gratuita. Claude Code debe verificar sus límites y condiciones actuales antes de elegirlo, y proponer a Miky las opciones.
3. La clave de acceso la pone Miky en la configuración y se guarda solo en su dispositivo; nunca va escrita en el código.
4. Sin internet no hay IA: la app sigue funcionando con las preguntas y ejercicios ya generados y guardados.
5. Debe manejar límites de uso del proveedor con un aviso claro, sin perder el progreso de la sesión.
6. Aviso para Miky: el texto de las fuentes que use la IA se envía al proveedor.

## Agenda y calendario

Cada día la app arma una agenda con un bloque de repaso corto de todos los cursos y un bloque de estudio nuevo de dos cursos principales; la V1 la exporta como archivo de calendario (.ics) y la V2 la conecta directo con Google Calendar.

**Estructura del día**

1. **Repaso:** todo lo que vence hoy, de todos los cursos, mezclado y con tope de tiempo.
2. **Estudio nuevo:** un tema nuevo en cada uno de los dos cursos principales del día, con la sesión guiada.
3. **Cierre:** mini prueba de lo estudiado, sin mirar.

**Cómo se eligen los dos cursos del día.** La IA calcula un puntaje por curso que combina: cercanía de la fecha de examen, cantidad de temas débiles o atrasados, dificultad percibida, y tiempo que Miky quiere dedicarle. Los dos con mayor puntaje son los principales de ese día. Los otros cursos siguen apareciendo en el bloque de repaso.

**Horario de clases y tiempo disponible.** En la V1 Miky escribe su horario de clases y las horas que puede estudiar por día (normal y pesado), y la agenda las respeta. En la V2 la app lee los horarios ocupados desde Google Calendar.

**Versión 1: exportación.** Genera un archivo .ics con los bloques del día y de la semana, que Miky importa a Google Calendar. Funciona sin internet.

**Versión 2: conexión directa.** Escribe y actualiza eventos en Google Calendar, y lee los horarios ocupados para ubicar el estudio en huecos libres. Requiere configurar permisos de Google (OAuth); Claude Code debe verificar los requisitos actuales y guiar el proceso paso a paso.

**Reajuste.** Si Miky se atrasa o cambia un examen, la agenda se recalcula y propone un plan reducido; no acumula lo atrasado.

## Datos, offline y plataformas

La app se construye como aplicación web instalable (PWA), que se usa igual en el celular Android y en la laptop, guarda los datos en el propio dispositivo y funciona sin internet salvo en lo que usa IA.

1. **Plataforma:** aplicación web instalable desde el navegador, con pantalla adaptable a cel y laptop. Una app Android nativa queda descartada en la V1 porque es bastante más trabajo.
2. **Datos locales:** cursos, fuentes, temario, historial de repasos y configuración se guardan en el almacenamiento del navegador (IndexedDB), para trabajar sin conexión.
3. **Respaldo:** exportar e importar todos los datos en un archivo, para no perderlos y para pasarlos entre dispositivos.
4. **Sincronización entre cel y laptop:** decisión pendiente (ver sección final). Antes de implementarla, Claude Code debe presentar a Miky las opciones con sus ventajas, límites y costo.
5. **Sin conexión:** estudiar, repasar, ver la agenda y usar el temporizador funcionan sin internet con el material ya generado; la IA y la sincronización esperan a que haya conexión.
6. **Fuentes:** carga manual en la V1; carga desde Google Drive en la V3.
7. **Privacidad:** los datos viven en los dispositivos de Miky; lo único que sale es lo que se envía al proveedor de IA.

## Pantallas y diseño

La app tiene siete pantallas, con un diseño oscuro y limpio inspirado en Astra: una ruta de nodos por curso, tarjetas claras y un botón grande de "Continuar", pero con el avance medido por recuerdo y sin bloqueos de pago.

| Pantalla | Qué muestra | Acción principal |
| --- | --- | --- |
| Hoy | Los dos cursos del día, repasos vencidos, primer paso pequeño, racha | Empezar sesión |
| Cursos | Lista de cursos activos y en mantenimiento, con nivel de preparación y días al examen | Abrir curso, crear curso |
| Curso | Ruta de nodos por tema (estado: nuevo, en repaso, dominado, se enfría), fuentes y temario editable | Elegir tema y enfoque |
| Sesión | Bloque actual, temporizador, pregunta o ejercicio, entrada de respuesta | Responder y continuar |
| Tutor | Chat con la IA sobre las fuentes del curso | Preguntar, pedir ejercicio |
| Agenda | Plan del día y de la semana, horario de clases, exportar .ics | Reajustar, exportar |
| Ajustes | Retención objetivo por curso, premio de ocio, tono de la IA, clave de IA, respaldo | Guardar |

**Reglas de diseño**

- Un nodo completado puede "enfriarse" con los días y volver a la cola de repaso; el porcentaje de preparación del curso refleja lo que Miky recuerda hoy, no los pasos completados.
- Los textos y botones de la app van en español.
- Cada pantalla debe ser usable con una mano en el celular.
- Todos los temas están desbloqueados.

## Límites, decisiones pendientes y criterios de éxito

Hay tres decisiones abiertas antes de implementar (sincronización, proveedor de IA y tono), y la herramienta tiene límites que Miky debe conocer desde el inicio.

**Límites conocidos**

- Una aplicación web no puede bloquear otras apps. El control de distracciones es el temporizador y el premio; el bloqueo duro lo da el control de apps del propio celular.
- Sin internet no hay IA, ni sincronización.
- La IA puede calificar mal una explicación abierta; por eso Miky puede corregir la nota.
- Lo olvidado de ciclos anteriores se reconstruye una vez con las fuentes de entonces; luego el mantenimiento es barato.
- Si los apuntes son escritura a mano o imágenes, la IA los lee según su legibilidad.
- Al inicio el motor usa parámetros estándar, sin historial de Miky.

**Decisiones pendientes**

1. **Sincronización cel y laptop:** respaldo manual por archivo (más simple), o un servicio en la nube con capa gratuita (más cómodo, con cuenta y configuración). Claude Code propone opciones y Miky decide.
2. **Proveedor de IA gratuito:** Claude Code verifica límites y condiciones vigentes y propone opciones.
3. **Tono de la IA:** por defecto directo y cercano; Miky confirma o ajusta.
4. **Modo reto ("duelo")** como el de Astra: fuera de la V1; Miky decide si lo quiere después.

**Criterios de éxito de la V1 (propuestos para validar)**

1. Miky abre la app y empieza una sesión en menos de un minuto, sin decidir qué estudiar.
2. Puede subir las fuentes de un curso y obtener un temario editable.
3. Cada día aparece un bloque de repaso que incluye temas de días anteriores, con intervalos que cambian según sus resultados.
4. Si deja de estudiar varios días, la app propone un plan reducido y no una pila de repasos.
5. La agenda se exporta a Google Calendar como archivo .ics.
6. Funciona instalada en el cel y en la laptop, y sin internet permite estudiar y repasar lo ya generado.
