# Operación de clases y mesa de torneo

## Asistencia

Las correcciones de registros existentes guardan actor, fecha y cambio de estado en
Actividad. El evento se escribe en la misma transacción que la corrección. El texto
libre de las observaciones no se copia a la bitácora. La protección por versión y
la resolución de conflictos sin conexión siguen vigentes.

## Avisos y recuperaciones

El alumno o un apoderado vinculado a ese alumno y escuela puede registrar y cancelar
avisos con conexión. El instructor revisa su justificación y confirma la recuperación.
La justificación nunca marca presencia ni modifica el avance técnico.

Una recuperación confirmada agrega al alumno a la lista de esa sesión. Las listas
preparadas para uso sin conexión conservan esta indicación y la justificación. Se
deben descargar otra vez para recibir cambios posteriores.

El cupo reserva los lugares de los alumnos asignados y las recuperaciones confirmadas.
Una ausencia justificada no libera automáticamente el lugar del alumno asignado.
Las recuperaciones sin cupo quedan en espera: el instructor usa «Revisar cupo» cuando
se libere un lugar. No se envían correos ni notificaciones push de estos avisos.

Un aviso cancelado se puede enviar de nuevo y vuelve al estado pendiente de revisión.
Los avisos del alumno se incluyen en su exportación de datos.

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
