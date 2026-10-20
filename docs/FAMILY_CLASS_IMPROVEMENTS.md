# Grupos, agenda y operación familiar

## Horario del profesor

Horario permite buscar alumnos por nombre o grado y copiar la selección de otra clase. Copiar no guarda ni altera el grupo de origen: requiere revisar y guardar la lista del destino. La asignación y espera mantienen el orden y las reglas de capacidad existentes. No se infieren grupos por edad ni por el nombre de la clase.

Se muestran alumnos actuales sin clase ni lista de espera, y una advertencia cuando quedan clases abiertas a toda la escuela. Si falla la carga de alumnos no se permite editar sus listas. Los horarios antiguos siguen funcionando hasta configurar sus listas explícitamente.

## Agenda familiar

Las clases y eventos de una misma escuela con el mismo identificador se reúnen cuando son compartidos por hermanos. Cada hijo conserva su enlace y, si difieren, su condición de clase/recuperación. Los cobros, exámenes y llamados individuales no se mezclan. El selector incluye hijos sin actividades.

La descarga ICS incluye toda la selección filtrada, no solo los elementos visibles por paginación. Usa fechas y horas de Chile convertidas a UTC, eventos sin hora de día completo, identificadores estables y texto escapado. Omite convocatorias sin fecha y horas inválidas o inexistentes por cambio de horario. Es una copia que el usuario importa voluntariamente a su calendario: no se suscribe a una URL pública ni se envían datos a terceros automáticamente. No se promete sincronización de cambios.

## Avisos de autorizaciones

Un aviso por adulto y escuela reúne las autorizaciones obligatorias pendientes de sus hijos. Los avisos propios de un estudiante adulto independiente siguen separados. Se conservan opt-in, frecuencia, claves únicas de envío y permisos. Rechazos explícitos y uso de imagen opcional no generan insistencia. El enlace abre uno de los perfiles pendientes; el texto indica revisar cada perfil cuando hay varios.

## Recuperaciones

La familia puede consultar clases y cupos para una fecha de los próximos 60 días, y elegir la clase. La consulta solo devuelve información agregada: ningún nombre, identificador o motivo de otros alumnos. Sin conexión se indica que los cupos no pueden comprobarse; los avisos offline conservan el flujo anterior.

El cupo es orientativo y no reserva. Usa el mismo criterio conservador de la promoción existente: asignados actuales más recuperaciones confirmadas, sin liberar automáticamente el lugar de un asignado por su aviso de ausencia. Los ya asignados conservan su lugar. Una solicitud necesita revisión del instructor; la espera justificada avanza con la promoción y bloqueos transaccionales existentes. Se conserva el orden por fecha de ingreso a espera.

## Resumen mensual

Inicio del profesor → Resumen del mes. Solo el profesor de la escuela (o administrador autorizado), sin ampliar el acceso de instructores a finanzas.

- Asistencia de alumnos con matrícula actual en días completos del mes; sin duplicar totales diarios con registros por clase y excluyendo ausencias justificadas del denominador. Sin registros no equivale a ausencia.
- Seguimiento por asistencia menor al 60%, con al menos cuatro registros del mes.
- Saldos actuales pendientes de mensualidades de ese período, y cantidad vencida al día de consulta.
- Importe bruto de pagos de alumnos marcados como recibidos en Caja con fecha de pago dentro del mes, incluidos abonos. No equivale a neto bancario ni a un cierre contable histórico.
- Convocatorias pendientes actuales, sin inventar fecha de examen ni limitarlas al mes seleccionado.

No se envían mensajes ni se cambian matrículas, listas o pagos automáticamente. No cambia autenticación, MFA, autorización de imagen, Tuu ni APK. No requiere migración de base de datos.
