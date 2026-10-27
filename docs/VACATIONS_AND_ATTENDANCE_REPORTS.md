# Vacaciones y consulta de asistencia

## Vacaciones y recesos

En **Clases → Horarios → Cambios del calendario → Vacaciones y recesos**,
profesores e instructores pueden agregar varios períodos durante el año con fecha
de inicio, término y motivo visible para las familias. Ambas fechas se incluyen.
Se pueden programar hasta 366 días hacia adelante y se requiere conexión.

Cada período se puede editar o retirar. Una edición concurrente exige cargar la
versión actual antes de guardar; actualizar la lista solicita descartar la edición
local. Una pérdida de conexión conserva el formulario abierto y deshabilita el
guardado. Si el receso ya comenzó, su inicio no se cambia y el término debe ser hoy
o posterior. Retirarlo restablece las clases desde hoy, conservando los días pasados.

Los períodos afectan a toda la escuela. Las suspensiones por fecha se conservan por
separado: retirar un período no retira otra suspensión ni otro período superpuesto.
El horario semanal no se modifica. La próxima clase, la agenda familiar, las nuevas
reservas y recuperaciones, la confirmación previa, el QR y los recordatorios usan el
calendario efectivo. La nueva asistencia de una sesión suspendida se rechaza,
incluido un registro preparado sin conexión antes del cambio.

No se borran asistencias, no se ajustan mensualidades y no se cancelan eventos
independientes. Las reservas y recuperaciones ya confirmadas requieren revisión del
profesor. Publicar un período no envía un comunicado por sí mismo; los avisos ya
recibidos por un teléfono no pueden retirarse.

Las familias pueden consultar los períodos de sus escuelas, sin editarlos.
El ejemplo docente incluye un receso ficticio futuro; los cambios no se guardan
en la escuela de ejemplo. Se mantienen los permisos y controles de acceso existentes.

## Reportes disponibles

- **Estadísticas:** porcentaje de asistencia por alumno, promedio de escuela y
  asistencia por horario en las últimas ocho semanas. El porcentaje general usa
  el historial; no dispone de selector de período ni de exportación Excel/CSV.
- **Asistencia:** registro por fecha y clase de presentes, ausentes y tardanzas.
- **Seguimiento:** alertas por ausencias registradas y alumnos inactivos. Los días
  sin lista no se convierten en faltas registradas. Las alertas de asistencia
  distinguen las ausencias justificadas.
- **Informes familiares:** el profesor prepara y publica un informe mensual de
  cada alumno con asistencia, avances, comentarios y objetivos. La familia solo ve
  los informes publicados.
- **Acompañamiento:** un caso puede cerrarse por retiro informado, pausa acordada o
  regreso a clases. El cierre no cambia la matrícula automáticamente. No hay aún
  un reporte consolidado de deserciones, una tasa histórica ni exportación de retiros.

La inactividad de Inicio, Estadísticas y Seguimiento descuenta los días de vacaciones y suspensiones de
toda la escuela, deduplicando los períodos superpuestos. La ventana de evidencia
para principiantes se extiende a los últimos 14 días sin cierre: un receso no crea
riesgo por sí solo ni elimina señales anteriores. Se conserva la fecha real de la
última presencia; el contacto reciente con la familia sigue usando días calendario.
Una alerta requiere revisión del instructor y nunca declara una deserción automática.

El porcentaje histórico de Estadísticas y las alertas recientes tienen criterios
distintos. El complemento del porcentaje histórico no debe interpretarse como un
conteo de faltas confirmadas.

## Implementación

La migración aditiva `20261104120000_class_vacations` crea `ClassVacation` sin
reescribir las excepciones diarias. Las mutaciones se serializan con el calendario
de clases y utilizan una versión para detectar ediciones simultáneas. El retiro
conserva `cancelledFrom` para respetar las suspensiones históricas. El calendario
expande los períodos dentro del rango consultado; no crea excepciones manuales
por cada día.
