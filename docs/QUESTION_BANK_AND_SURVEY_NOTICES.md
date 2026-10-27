# Banco de preguntas y avisos de encuestas

## Banco reutilizable por escuela

En **Exámenes → Configurar evaluación teórica por grado → Banco de preguntas y
selección aleatoria**, el profesor puede guardar preguntas comunes a la escuela o
asociadas al grado seleccionado. Se admiten entre dos y seis alternativas y una
respuesta correcta. El banco permite buscar, consultar por páginas, editar con
control de versión y archivar sin alterar las evaluaciones anteriores. Las
preguntas y la clave de respuestas solo se consultan desde los permisos docentes;
el acceso de alumnos y familias no las incorpora.

**Guardar preguntas del borrador en el banco** valida toda la selección antes de
escribir. Los textos que ya existen para el mismo grado se omiten; no se sustituyen
preguntas existentes. El máximo es de 2.000 preguntas activas por escuela.

**Generar selección aleatoria para este grado** utiliza las preguntas activas del
grado y las comunes. Selecciona sin reemplazo y sin repetir un mismo texto. Si no
hay suficientes preguntas distintas, se solicita reducir la cantidad o completar
el banco. También puede copiarse una selección manual de hasta 100 preguntas.

La selección se copia al borrador actual, después de confirmar su reemplazo cuando
hay preguntas escritas. No activa la teoría, no guarda una versión por sí sola y
no cambia convocatorias anteriores. El profesor revisa y guarda el cuestionario
mediante el flujo existente. Las nuevas convocatorias conservan su copia de las
preguntas, respuestas correctas y condiciones. Modificar o archivar una pregunta
del banco no modifica esa copia.

## Publicación y recordatorio de encuestas

En el borrador de una encuesta, **Avisos de publicación y vencimiento** permite
activar el aviso inicial y un recordatorio uno, dos, tres o siete días antes del
cierre. El recordatorio requiere fecha límite. Se seleccionan correo electrónico,
notificación de la app o ambos. Todas estas opciones empiezan desactivadas.

La publicación sigue siendo explícita y presenta las condiciones antes de
confirmar. Los avisos y su programación quedan fijados con la encuesta publicada;
cerrarla o archivarla impide nuevos envíos. El estado agregado se consulta en
**Consultar avisos**, diferenciando cola, proceso, aceptación del canal, omisiones
y fallos. Un aviso aceptado por el proveedor no demuestra recepción ni lectura.

Cada adulto decide los canales de esa escuela desde **Cómo quiero recibir avisos
de comunicados y encuestas**. Se reutilizan las preferencias existentes sin
activarlas. La entrega vuelve a comprobar correo confirmado, acceso independiente,
edad, matrícula/vínculos familiares y preferencias vigentes. Los perfiles demo,
los menores, los perfiles gestionados y las familias sin un alumno actual no son
destinatarios. Un alumno con una pausa acordada puede responder; un retiro
confirmado deja de habilitar ese vínculo para nuevas encuestas y avisos.

No se avisa a una cuenta que ya respondió. Los hermanos no duplican al adulto
destinatario. La publicación toma la audiencia actual; una incorporación posterior
puede entrar al recordatorio mientras conserve acceso y no haya respondido. No se
intenta el recordatorio el mismo día de la publicación, para evitar dos avisos
seguidos. Las fechas se interpretan en Chile y el plazo incluye el día de cierre.

## Cola y recuperación

`SurveyNoticeDispatch` conserva un trabajo por encuesta, cuenta, clase de aviso y
canal. La publicación lo crea dentro de su transacción. El trabajador revisa cada
minuto, recupera trabajos interrumpidos y usa una clave estable de idempotencia
para el canal. Los fallos temporales se reintentan con espera creciente hasta cinco
intentos, durante un máximo de veinte horas y mientras la encuesta siga abierta.
No se agregan nombres, preguntas, respuestas o datos de salud al mensaje.
Los metadatos de envío se eliminan automáticamente una vez transcurridos 90 días
desde el cierre, el archivo o el vencimiento de la encuesta. Esta limpieza no
elimina las respuestas ni modifica los resultados agregados.

El enlace común `/encuestas?dojo=…` permite abrir la encuesta desde una cuenta de
alumno adulto o apoderado; los permisos se verifican en la API. El flujo no envía
WhatsApp ni SMS. Las tareas automáticas permanecen desactivadas en los recorridos
de prueba y los transportes se sustituyen por dobles locales.
