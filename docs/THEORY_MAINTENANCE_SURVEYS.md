# Evaluación teórica, mantenimiento y encuestas

## Evaluación de alternativas

**Profesor → Examen → Configurar evaluación teórica.** La función empieza desactivada para todas las escuelas. El profesor guarda un cuestionario para cada grado objetivo y decide en qué grados exigirlo. Cada pregunta tiene entre dos y seis alternativas y una sola respuesta correcta. Se definen el porcentaje mínimo, los intentos permitidos y los días para responder desde la convocatoria.

Al activar la función, las nuevas convocatorias de los grados configurados reciben una copia de las preguntas y condiciones. Cambiar el cuestionario o desactivar la función no modifica convocatorias anteriores. Repetir un llamado al mismo grado conserva el cuestionario, plazo e intentos; una convocatoria nueva después de cancelar permite volver a evaluar con condiciones nuevas, conservando el historial anterior.

**Familia → seleccionar hijo y escuela → Progreso → Evaluación teórica.** El apoderado adulto puede abrir el cuestionario para que responda el alumno, sin crear una cuenta ni pedir un teléfono al menor. Los alumnos adultos con acceso independiente lo encuentran en **Progreso**. Los menores y perfiles administrados consultan su estado; la rendición se abre desde una cuenta adulta autorizada. El equipo docente puede abrir y registrar una rendición supervisada desde la ficha del alumno.

Se puede guardar un borrador y continuar desde otra sesión autorizada. Iniciar, guardar y entregar necesitan conexión. Las respuestas sin guardar permanecen únicamente mientras la página siga abierta; no se promete una evaluación sin conexión. La versión del intento impide sobrescribir un guardado realizado en otra sesión. Una entrega repetida con las mismas respuestas conserva el resultado original.

La corrección y el límite de intentos se comprueban en el servidor. Las respuestas correctas no se incluyen en consultas de alumnos, familias, exportaciones personales ni listas de examen descargadas. El resultado teórico es independiente de las notas prácticas. Para una convocatoria que lo exige, aprobar la teoría es necesario para confirmar el ascenso; no se emite un diploma ni se cambia el grado al entregar el cuestionario. El historial conserva los intentos y distingue la rendición supervisada.

No se incorporan preguntas de ejemplo como si fueran un programa oficial. El profesor define el contenido adecuado a la edad, al grado y a las reglas de su escuela. La evaluación desde casa no acredita por sí sola que el alumno respondió sin ayuda. El panel muestra las últimas 30 convocatorias; el historial anterior se conserva.

## Mantenimiento del material

**Escuela → Gestión → Mantenimiento.** Profesor e instructor registran una incidencia sobre un artículo del inventario, con detalle, responsable docente opcional, fecha de revisión y costo total registrado en pesos chilenos.

Estados: pendiente, en reparación, resuelta y cancelada. Cada actualización requiere una nota y conserva autor, fecha y cambios. Se pueden reabrir incidencias; las ediciones simultáneas requieren actualizar antes de guardar. La lista y el historial tienen paginación.

Registrar una reparación no altera automáticamente las unidades utilizables, los préstamos ni los gastos de Caja. Si un material deja de ser utilizable, el equipo ajusta el inventario con su motivo; si hubo un gasto, lo registra en Caja. La fecha de mantenimiento y las alertas existentes siguen su funcionamiento habitual.

## Encuestas a las familias

**Profesor → Gestión → Encuestas.** Se crea un borrador con alternativas y comentarios opcionales. Puede revisarse antes de publicar. Publicar fija las preguntas y el plazo; para cambiarlos corresponde crear otra encuesta. El profesor puede cerrar y archivar, conservando las respuestas.

**Familia → Encuestas** y **Alumno adulto → Encuestas**. Participan apoderados adultos actualmente vinculados y alumnos adultos con acceso independiente. Cada cuenta responde una vez por encuesta y escuela, aunque tenga varios hijos. Las respuestas enviadas no se editan; repetir el mismo envío no crea otra respuesta. La fecha límite incluye el día indicado en Chile.

Los resultados docentes se muestran agrupados y sin nombres desde tres respuestas por pregunta. El sistema registra la cuenta para evitar duplicados: no se ofrece anonimato absoluto. Se pide no incluir nombres, datos de salud ni otros datos sensibles en los comentarios. Ningún participante puede consultar respuestas ajenas. Los avisos por correo y notificaciones de la app requieren activación del profesor y preferencias expresas del adulto; inicialmente están desactivados. No se envía WhatsApp. Consulta [Banco de preguntas y avisos de encuestas](QUESTION_BANK_AND_SURVEY_NOTICES.md) para la configuración y los controles de entrega actuales.

Límites: 20 preguntas por encuesta, hasta 10 alternativas, 5.000 respuestas y 100 encuestas no archivadas por escuela. Se muestran hasta 100 archivadas recientes y los primeros 500 comentarios por pregunta, indicando cuando hay más. Las encuestas no archivadas tienen prioridad; los registros anteriores se conservan.

## Integración

Migración aditiva `20261102120000_theory_maintenance_surveys`: tablas nuevas y campos de teoría inicialmente desactivados, sin modificar resultados históricos. Se conservan autenticación, roles, MFA, autorizaciones obligatorias, tarifas y el estado pausado de Tuu. La firma y la reconstrucción del APK siguen pendientes; estas funciones se publican como parte del sitio que carga el instalador actual.

Las exportaciones personales incluyen intentos teóricos propios o gestionados por la cuenta, respuestas propias a encuestas y acciones propias de mantenimiento. Se excluye la clave de corrección de los cuestionarios.
