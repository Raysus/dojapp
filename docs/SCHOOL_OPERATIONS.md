# Calendario, etapas de inscripción y comunicados

## Calendario de excepciones

Horario → Cambios del calendario. Profesores e instructores pueden suspender todas las clases de una fecha o una clase concreta; también cambiar las horas o indicar el nombre de un reemplazo para esa sesión. El nombre de reemplazo es información pública para la familia, no una asignación de permisos. Las fechas deben corresponder al día semanal de la clase y estar entre hoy y un año. Los cambios de hora son dentro del mismo día; una reprogramación a otro día requiere suspender el original y coordinar una recuperación.

Las excepciones no reescriben el horario recurrente, asistencias históricas, planes o reservas. Pueden retirarse para restablecer el horario. La publicación y el retiro quedan auditados. Los cambios serializan con las listas de clase y las revisiones de recuperación.

La agenda familiar, próxima clase de alumnos y preparación docente aplican las suspensiones y las horas especiales. La agenda muestra la suspensión; la exportación ICS usa un evento cancelado con identidad de la clase original. Una copia ya importada en un calendario externo no se actualiza por sí sola.

Hay recordatorios de clases semanales para cuentas con dispositivos y preferencias de clases activos, en los horarios habituales de víspera/día. Se agrupan por destinatario y escuela y solo incluyen grupos asignados o recuperaciones confirmadas. Las sesiones suspendidas se excluyen y las horas especiales se respetan. No se puede retirar un aviso que ya recibió un teléfono antes del cambio. Los recordatorios de eventos manuales son independientes: una suspensión del horario no cancela seminarios u otros eventos publicados por separado.

Las nuevas solicitudes y revisiones de recuperación rechazan sesiones suspendidas; tampoco se promueve la espera de una sesión suspendida. Las recuperaciones ya confirmadas se conservan para revisión manual, con la suspensión visible en el calendario. No se envían confirmaciones de recuperación pendientes si la clase fue suspendida. La asistencia nueva para una sesión suspendida se rechaza, incluido un registro offline que llega después del cambio; sus pendientes necesitan revisión.

Sin conexión se indica que no se pueden comprobar cambios nuevos. No se presenta una ausencia de datos como confirmación de que la clase funciona. No se cambió el almacenamiento previo de jornadas offline.

## Inscripción por etapas

Inscripciones permite buscar y filtrar las solicitudes cargadas (las 200 más recientes): correo sin verificar, solicitud nueva, documentación pendiente, clase de prueba, lista para matricular, matriculada o rechazada.

Las etapas se guardan solo en solicitudes verificadas y pendientes. Clase de prueba requiere una fecha futura o de hoy y las autorizaciones obligatorias vigentes. Documentación pendiente es coordinación interna de documentos adicionales; no se agregaron cargas de archivos. La nota de etapa es privada del profesor y no se incorpora al enlace público de verificación.

Para aprobar, el profesor debe guardar «Lista para matricular» y seleccionar el grado de ingreso. La aprobación conserva los controles originales de correo, cupo, RUT, responsables adultos y autorizaciones. Participación y lesiones siguen obligatorias; imagen sigue opcional. Una etapa no crea una cuenta, reserva una clase, crea matrícula ni manda un mensaje por sí sola. Las matrículas existentes no cambian.

## Comunicados y lectura

Inicio del profesor → Comunicados de la escuela. El profesor publica; instructores pueden leer. Aparecen en el inicio del alumno y en Familia, usando los vínculos vigentes. Es una bandeja dentro de Dojirapp: no dispara correo, SMS, WhatsApp ni una suscripción nueva de push.

La publicación toma una lista fija de cuentas destinatarias actuales: alumnos y apoderados vinculados a alumnos matriculados, sin duplicar al adulto por hermanos. Las incorporaciones posteriores requieren un nuevo comunicado. La lectura no se marca por abrir el mensaje: cada cuenta pulsa «Confirmar lectura». Se registra la primera confirmación con hora del servidor, de forma idempotente. Una cuenta no puede confirmar por otra ni acceder al detalle de lectura de otros.

El profesor consulta el listado y la cantidad de confirmaciones, distinguiendo cuentas de apoderados y alumnos. Los apoderados no necesitan usar la cuenta del niño. El texto publicado es inmutable; para corregirlo se retira y se publica otro. Las confirmaciones históricas se conservan y el profesor puede consultar comunicados retirados; las familias dejan de verlos. La confirmación registra una acción de lectura, no certifica comprensión ni entrega de notificaciones externas.

No se incluyen datos de tarjetas ni información de salud en estas funciones. Los textos del calendario y del comunicado son visibles a sus destinatarios; la interfaz lo explica antes de publicarlos. Las confirmaciones propias se incluyen en la exportación de datos personales. Se conservan JWT, MFA, roles y validación actual de vínculos familiares.

## Publicación

Migración aditiva `20261028120000_school_operations`. Agrega excepciones, comunicados/recibos y columnas de seguimiento de inscripción. No modifica pagos, comisión del 1%, Tuu ni APK. No se publican comunicados ni cambios reales en la escuela demo durante la revisión.
