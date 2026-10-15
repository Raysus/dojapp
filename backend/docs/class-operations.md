# Operación de clases y mesa de torneo

## Asistencia

Las correcciones de registros existentes guardan actor, fecha y cambio de estado en
Actividad. El evento se escribe en la misma transacción que la corrección. El texto
libre de las observaciones no se copia a la bitácora. La protección por versión y
la resolución de conflictos sin conexión siguen vigentes.

## Avisos y recuperaciones

El alumno o un apoderado vinculado a ese alumno y escuela puede registrar y cancelar
avisos. La pantalla `/avisos` permite preparar una copia por cuenta y guardar nuevos
avisos sin conexión. Se reintentan con esa misma cuenta abierta al recuperar la señal,
al volver a la app y cada 30 segundos mientras está visible. Los envíos pendientes
se muestran separados de los recibidos por la escuela. Las cancelaciones de avisos
recibidos requieren conexión. La copia queda separada por cuenta, escuela y alumno;
no contiene el resto de los datos del panel familiar. Reabrir la pantalla sin señal
requiere prepararla antes y mantener vigente la sesión existente. Las instalaciones
que cargan el sitio HTTPS preparan también la entrada de la app; las instalaciones
con archivos incluidos en el paquete usan esos mismos archivos locales.

Cada envío usa un identificador estable y un recibo persistente en el servidor. El
recibo está vinculado a la cuenta, escuela, alumno y contenido del envío. Reintentar
una respuesta perdida devuelve el aviso actual sin duplicarlo ni reabrir uno cancelado.
El servidor vuelve a comprobar los permisos antes de aceptar incluso los reintentos.
El instructor revisa su justificación y confirma la recuperación.
La justificación nunca marca presencia ni modifica el avance técnico.

Una recuperación confirmada agrega al alumno a la lista de esa sesión. Las listas
preparadas para uso sin conexión conservan esta indicación y la justificación. Se
deben descargar otra vez para recibir cambios posteriores.

El cupo reserva los lugares de los alumnos asignados y las recuperaciones confirmadas.
Una ausencia justificada no libera automáticamente el lugar del alumno asignado.
Las recuperaciones justificadas sin cupo quedan en espera. Se promueven por orden
de entrada a la espera al cancelar una reserva o aumentar el cupo; una revisión cada
minuto cubre también cambios de integrantes. Solo se promueven alumnos que siguen
perteneciendo a la escuela y que no tengan una ausencia justificada en esa sesión.
El cambio se registra en Actividad y no modifica la asistencia. «Revisar cupo» sigue
disponible para el instructor. Los cambios de recuperación (confirmación, espera y cancelación) generan eventos
persistentes en la misma transacción. Un proceso cada minuto los envía por push al
alumno y sus apoderados actualmente vinculados, según su preferencia de clases y
recuperaciones. No se incluyen motivos de ausencia ni observaciones en el mensaje.
Cada cambio tiene una versión: los estados superados se descartan. Los fallos de
entrega se reintentan con espera progresiva y deduplicación por destinatario. Requiere
que el usuario haya activado notificaciones en su dispositivo; no envía correos.

Un aviso cancelado se puede enviar de nuevo y vuelve al estado pendiente de revisión.
Los avisos del alumno se incluyen en su exportación de datos.

## Preparación de jornada y sincronización

«Preparar jornada sin conexión» descarga horarios, listas (incluidas recuperaciones
confirmadas), planes y cierres actuales/anteriores para la fecha elegida. Presenta
el detalle por clase y la hora de descarga. No publica una jornada nueva si falla
alguna descarga, ni reemplaza las asistencias locales pendientes. Prepara también
la apertura de Asistencia y `/sincronizacion`; las respuestas API no se guardan en
el service worker. Es necesario mantener la sesión vigente y actualizar la copia
con conexión para recibir cambios posteriores.

El Centro de sincronización muestra listas pendientes, errores y conflictos, avisos
pendientes y recibidos, borradores de cierre y jornadas descargadas. Los datos nuevos
se separan por cuenta. Las escuelas del instructor se descargan desde sus pertenencias
vigentes; los envíos siguen comprobando los permisos en el servidor. El centro y la
pantalla Asistencia comparten el mismo envío con exclusión entre pestañas donde el
navegador lo permite. El token de escritura queda fijado a la cuenta que comenzó el
envío. Las confirmaciones de asistencia en el centro corresponden a este dispositivo.
Los conflictos se resuelven explícitamente desde la lista, conservando ambas versiones.

## Cierre de clase

Disponible solo para instructores de la escuela, desde Asistencia. Registra contenido
trabajado, pendientes y una observación breve. Al escribir guarda un borrador local
por cuenta, escuela, fecha y clase, incluso sin conexión. El centro enlaza estos
borradores. Para confirmar se requiere conexión y que la lista completa haya llegado
al servidor; los cierres no se envían automáticamente.

El servidor calcula el resumen desde los registros recibidos: presentes, ausentes,
tardanzas, justificaciones y recuperaciones utilizadas. Conserva el título del plan,
autor, fecha y número de revisión, con una entrada en Actividad sin los textos libres.
Un identificador estable evita duplicados al perderse una respuesta. Las revisiones
requieren la versión conocida; un conflicto muestra el cierre recibido y exige una
revisión explícita. Los pendientes se muestran al abrir la siguiente clase del mismo
horario. El cierre no bloquea correcciones posteriores de asistencia: su resumen es
una copia del momento de confirmación y se actualiza confirmando otra revisión.

## Cupos

Las clases existentes conservan su lista y funcionan sin límite hasta configurar uno.
La lista de espera conserva el orden de asignación; al retirar un alumno o ampliar
el cupo, se admite primero a quien ya estaba esperando. La API valida que todos sean
alumnos de la misma escuela. Los identificadores de las listas no se exponen al alumno.

Las confirmaciones y los cambios de cupo se coordinan con un bloqueo de la clase.
Se impide reducir cupos por debajo de recuperaciones ya confirmadas o cambiar el día
/ archivar la clase mientras tenga recuperaciones futuras confirmadas.

## Torneos

En torneos organizados por la escuela, «Mesa en vivo» permite asignar tatami, hora y
bloque reservado, llamar, iniciar y registrar ganador mediante el flujo de resultados
existente. El bloque de mesa es ajustable y no define la duración reglamentaria.

La mesa impide solapamientos de tatami y de competidores entre categorías. Los alumnos
se reconocen por usuario y los invitados por nombre y club. Cada tatami puede tener
un combate en curso y otro llamado con competidores diferentes. No se permite llamar
un combate sin dos participantes o sin tatami. La exportación CSV incluye tatami y hora.

La mesa y «Mis llamados de torneo» se actualizan cada 15 segundos mientras están
abiertos y visibles. Los llamados del alumno están limitados a sus inscripciones.
Los cambios de operación y los resultados se coordinan bloqueando el torneo.

## Validación

`npx tsx scripts/qa-class-operations.ts`, desde backend, crea una base PostgreSQL
local temporal, aplica todas las migraciones y valida reintentos simultáneos,
permisos reales, cancelación concurrente, FIFO, ampliación/reducción de cupo y la
revisión periódica, la cola persistente de notificaciones y cierres concurrentes con
reintentos, historial, resúmenes y permisos reales. La elimina al terminar; no acepta destinos remotos. Se ejecuta
también en CI con PostgreSQL temporal. Las pruebas de cola, almacenamiento nativo,
reapertura y límites del service worker están en la suite de frontend.
