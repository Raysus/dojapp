# Retiro de menores, objetivos y preparación para examen

## Accesos

- Profesor/instructor: ficha del alumno → Retiro autorizado, Objetivos de entrenamiento y Preparación para examen. El tablero de examen enlaza a la ficha.
- Apoderado: Familia → Resumen → Retiro autorizado; Familia → Progreso → Objetivos y Preparación para examen.
- Alumno: Progreso → Objetivos y Preparación para examen. No se expone la lista de adultos autorizados desde su cuenta.

Los paneles consultan al abrirse y se pueden actualizar. Requieren conexión: no guardan copias de autorizaciones ni decisiones de retiro en el dispositivo. Cada ruta comprueba matrícula, escuela y rol o vínculo vigente; las mutaciones vuelven a comprobarlos dentro de una transacción. Se mantienen los controles globales de autenticación y las cuentas demo de solo lectura.

## Retiro autorizado

El apoderado adulto vinculado registra nombre completo, relación y fecha de vencimiento (inclusive, fecha de Chile, máximo un año). Solo se habilita para estudiantes menores de 18 años con fecha de nacimiento registrada. No crea cuentas, permisos de acceso ni modifica las autorizaciones legales de participación, lesiones o imagen.

El instructor verifica la identidad presencialmente y registra el retiro en el momento. Se conserva quién autorizó y quién registró, con fecha/hora del servidor. No se solicitan fotografías, documentos ni números de identidad. Las pulsaciones repetidas durante dos minutos se rechazan consultando el historial de ese alumno. Puede haber más de un retiro en un día para jornadas con varias sesiones.

Quien emitió la autorización puede revocarla; el profesor también puede hacerlo. Otros apoderados e instructores no pueden revocar una autorización ajena. El instructor puede anular un registro de retiro equivocado con un motivo, conservando el registro original. El historial y los motivos de corrección son visibles para la familia.

La autorización queda inválida si vence, se revoca, el alumno deja de ser menor o se elimina el vínculo del apoderado emisor. Se guarda el ID del vínculo original: volver a vincular esa cuenta no reactiva autorizaciones antiguas. No reemplaza las comprobaciones presenciales ni un protocolo especial comunicado a la escuela.

Se muestran las últimas 100 autorizaciones y 20 retiros por autorización. Los registros se conservan y se eliminan en cascada al eliminar al alumno o la escuela. No se envían mensajes externos automáticamente.

## Objetivos

Profesor e instructor crean hasta 20 objetivos activos por alumno, con una explicación de cómo trabajarlos y fecha opcional de revisión. Registran avances con estado En trabajo, Logrado o En pausa; cada avance conserva su nota, autor y fecha. La versión del objetivo evita sobrescribir una revisión ajena sin recargar.

El alumno y sus apoderados vigentes ven los mismos objetivos y avances, sin poder modificar la evaluación. Todos los textos son visibles para la familia; no son notas médicas ni privadas. No se cambia el grado ni se convoca automáticamente. Se muestran los últimos 100 objetivos y 30 avances por objetivo; el resto se conserva.

## Preparación para examen

Reutiliza el motor de requisitos existente para obtener el próximo grado, tiempo en el grado, clases y edad mínima configurados por la escuela. Comprueba también las autorizaciones obligatorias vigentes. Imagen sigue siendo opcional y no afecta el estado.

El instructor registra cuatro áreas de preparación: técnicas básicas, formas/secuencias, aplicación con compañero y conducta/seguridad/comprensión, además de observaciones visibles para la familia. La revisión se asocia al próximo grado y a la fecha de inicio de la etapa actual; no reutiliza una revisión de una etapa anterior. El guardado comprueba ambas versiones, la matrícula vigente y la versión de otra revisión simultánea.

Es una ayuda para decidir la convocatoria: no añade bloqueos al proceso existente ni califica o promueve automáticamente. Si no se han configurado requisitos de edad, clases o tiempo, la interfaz lo indica expresamente. Los pagos siguen su proceso habitual; no se deduce solvencia ni se aplica un bloqueo financiero.

## Datos personales y publicación

La exportación del alumno incluye objetivos, revisiones, preparación técnica y autorizaciones/retiros asociados. La exportación del apoderado incluye las autorizaciones que emitió. Las rutas GET responden con `Cache-Control: no-store`. El log de auditoría registra las acciones sin copiar nombres de terceros, comentarios de progreso ni motivos de corrección.

Migración aditiva `20261029120000_student_development`: tablas nuevas, índices, claves foráneas y validación de estados; no modifica matrículas, roles, pagos, consentimientos ni asistencias anteriores. No contiene datos iniciales ni acepta acuerdos por nadie.
