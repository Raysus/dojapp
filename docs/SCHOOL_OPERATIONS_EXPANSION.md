# Operación diaria, continuidad y funciones por escuela

## Accesos

En **Inicio → Registro rápido** el equipo docente puede guardar observaciones
administrativas o justificar una ausencia. Los datos de salud conservan su ficha
autorizada. El profesor responsable puede abrir desde allí el registro existente
de pagos y abonos por familia; no se crea un segundo mecanismo de cobro.

En **Más → Reportes y continuidad** se consultan listas registradas por período,
alumno y grupo y se descargan Excel o CSV. El Excel contiene hojas separadas de
resumen, listas y continuidad. Las celdas de texto se exportan como texto y el CSV
neutraliza fórmulas introducidas mediante nombres o comentarios.

**Más → Importar historial** permite incorporar asistencias y pagos anteriores.
**Más → Conciliación bancaria** permite revisar una cartola y vincular abonos con
cobros pendientes. Ambos requieren vista previa y confirmación del responsable.
Consulta los formatos y límites en `RECORD_IMPORTS_AND_BANK_RECONCILIATION.md`.

## Criterios de los informes

Las presencias, tardanzas, ausencias sin justificar y justificadas se informan por
separado. La falta de listas registradas no se convierte en ausencia ni retiro.
Las fechas finales son inclusivas. El porcentaje excluye justificadas, clases
suspendidas y fechas con pausa o retiro, conservando los registros originales.

La tasa de retiro utiliza retiros expresamente confirmados de los alumnos que
formaban la cohorte matriculada al inicio del período, según las fechas disponibles.
No reemplaza una investigación de deserción ni infiere un retiro por inactividad.
Los filtros de alumno y grupo también delimitan los cambios y la cohorte informada.

## Pausas, retiros y reincorporaciones

El responsable abre un alumno del informe y registra una pausa individual con
fechas, un retiro confirmado o una reincorporación. Una pausa puede retirarse desde
hoy; la historia previa se conserva. Se solicitan motivos administrativos sin
antecedentes clínicos. Coordinación y auditoría no reciben estos textos privados.

Las pausas y retiros se comprueban en la fecha de la clase para asistencia,
sincronización offline, confirmaciones, QR y recuperaciones. Las listas ya guardadas
no se borran. El seguimiento descuenta períodos no activos y no presenta alumnos
actualmente pausados o retirados como nuevos casos de inactividad. El retorno no
borra el seguimiento anterior.

La matrícula y el cupo del grupo se conservan. **No se cambian cuotas, becas,
mandatos ni pagos automáticamente.** Cualquier ajuste financiero corresponde al
responsable mediante los controles existentes de Finanzas.

## Funciones adicionales C, D y E

En **Mi cuenta → Mis funciones** una persona accede a sus asignaciones vigentes,
además de su cuenta y vínculos familiares actuales. El responsable las asigna en
**Más → Asignación de funciones**, usando el correo de una cuenta adulta,
independiente y verificada. Se requiere fecha de nacimiento para confirmar su
mayoría de edad y aceptar personalmente el acuerdo de gestión vigente.

- **Coordinación:** consulta informes, calendario y equipo de cada escuela asignada,
  y consulta las asignaciones existentes. El responsable administra las funciones;
  el equipo docente mantiene la edición de clases y decisiones docentes.
- **Auditoría y contabilidad:** consulta informes, movimientos y actividad
  administrativa de las escuelas asignadas, con exportación. No modifica datos ni
  accede a observaciones privadas o antecedentes clínicos.
- **Juez de torneo:** asignación temporal a un torneo organizado por la escuela,
  con alcance de un tatami o todos los del torneo. Opera el marcador de combates
  iniciados por el organizador y confirma ganadores. El cálculo existente actualiza
  las llaves y posiciones. No recibe perfiles de estudiantes ni matrículas ajenas
  a los participantes visibles de sus combates.

Cada asignación tiene inicio, término opcional y versión para impedir cambios
concurrentes. El juez requiere término dentro de un año. Se pueden retirar o
reprogramar las funciones; la revocación se comprueba en el servidor antes de
operar. Las funciones no cambian el rol principal ni conceden permisos docentes.
No se amplían los guards ni las políticas generales existentes.

## Evaluaciones y encuestas

El banco reutilizable y la selección aleatoria por grado se abren desde la
configuración del cuestionario. Los avisos de encuestas requieren activación del
profesor y preferencias de cada destinatario. Los detalles y el comportamiento de
la cola están en `QUESTION_BANK_AND_SURVEY_NOTICES.md`.

## Validación y despliegue

La migración es aditiva y se aplica después de `20261104120000_class_vacations`.
Las nuevas tablas tienen restricciones de alcance, fechas, estados y alternativas.
No cambia consentimientos, autenticación, MFA, comisiones ni la pausa de Tuu.

`backend/scripts/qa-school-expansion.ts` crea y elimina una base PostgreSQL de
prueba a partir de una URL local terminada en `/operations_qa`. Comprueba
importaciones, reversión de lotes, continuidad y accesos C/D/E sin transportar
correos, notificaciones ni pagos. El flujo de CI lo ejecuta antes de desplegar.
