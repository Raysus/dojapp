# Agenda familiar y preparación diaria

## Dónde se encuentran

- **Familia → Agenda familiar**, o «Ver la agenda de todos mis hijos»: reúne hijos y escuelas vinculadas al adulto. Filtros por alumno y tipo de actividad; carga visual inicial de 12 elementos, con «Ver más» y actualización manual.
- **Cuenta → Avisos**: permite activar avisos de autorizaciones y elegir separación mínima de 1, 3 o 7 días para recordatorios de un mismo pago o autorización. Requiere una suscripción de avisos activa. Los avisos nuevos de autorizaciones están desactivados por defecto.
- **Escuela → Seguimiento**: «Asistencia que conviene revisar», con filtros por ausencias consecutivas o baja asistencia y acceso a la ficha. No envía mensajes ni cambia matrículas.
- **Inicio del profesor/instructor → Prepara tu próxima clase**: identifica la siguiente clase del horario y reúne alumnos, grados, recuperaciones, participación, plan, objetivos del cierre anterior y material relacionado. Abre la jornada correspondiente para preparar su copia sin conexión.

## Criterios

### Agenda

Clases de los próximos 14 días; eventos, llamados a torneo y vencimientos de los próximos 30 días; también incluye deudas vencidas y cobros sin vencimiento. Las convocatorias a examen se muestran **sin fecha confirmada**: la fecha de convocatoria no se presenta como fecha del examen. Los llamados a torneo provienen del servicio autorizado existente; no se inventan horarios ni llamados antes de que el torneo los tenga.

Los grupos configurados incluyen únicamente al alumno asignado, más recuperaciones confirmadas. Una ausencia justificada excluye la clase de ese alumno en la fecha correspondiente. Los horarios antiguos sin grupo configurado conservan su alcance a los alumnos de la escuela. La agenda no cambia reservas, pagos ni autorizaciones.

Los datos se limitan a vínculos familiares y matrículas vigentes, con comprobación de acceso antes de devolver el resultado. No se incluyen salud, contactos, notas privadas ni material restringido. Los enlaces conservan los permisos del destino.

### Recordatorios

Se comprueban las autorizaciones obligatorias vigentes a las 09:00 de Chile. Solo se avisa sobre respuestas pendientes, no sobre un rechazo explícito. Rechazar imagen no provoca un recordatorio ni impide participar. El adulto recibe los avisos de sus hijos; un menor no recibe estos recordatorios desde su perfil. Un estudiante adulto con acceso independiente puede recibir los suyos.

La separación configurada reduce repeticiones de recordatorios del mismo cobro o autorización usando el historial de envíos y días de calendario en Chile, incluidos cambios de horario. No crea cobros automáticos ni avisos diarios de pagos: conserva los hitos habituales de vencimiento. Las convocatorias, publicaciones de informes y cambios de recuperaciones siguen sus avisos inmediatos y preferencias existentes.

Las claves únicas de envío evitan repetir un aviso en cada ejecución. Los fallos de entrega permiten reintento; no se registran secretos ni contenido de las autorizaciones en los avisos. La versión de la app anterior que guarda solo las tres preferencias originales no borra las preferencias nuevas.

### Seguimiento

Se analizan los últimos 28 días completos, excluido el día actual para evitar evaluar una jornada todavía abierta. Se alerta por:

- Tres días registrados consecutivos con ausencias sin justificar. Una presencia o ausencia justificada en un día corta la racha.
- Menos del 60% de asistencia, con un mínimo de cuatro registros computables.

Solo cuentan sesiones con registros. No tener lista no equivale a faltar. Se excluyen ausencias justificadas del porcentaje. Si existen registros por clase en una fecha, se omite el total genérico del día para no duplicar. Estas señales no constituyen una decisión automática sobre el alumno.

### Preparación de clase

Reutiliza las consultas existentes de asistencia, plan y cierre, con permisos de profesor/instructor. El material se selecciona por grados de los alumnos esperados y material general. El material docente mantiene su etiqueta y acceso restringido. Los errores parciales se muestran como información no disponible; no se presentan como ausencia de alumnos o de objetivos.

La tarjeta no copia salud ni notas privadas. Es un resumen de preparación; las restricciones de entrenamiento siguen en la ficha y lista autorizadas. La lista puede cambiar y se consulta nuevamente al abrir la jornada. No se escriben asistencias, cierres ni decisiones automáticamente.

## Despliegue

Migración aditiva `20261026120000_family_agenda_reminders`: preferencias opcionales, frecuencia validada en API y base e índice de historial. No modifica roles, autenticación, MFA, textos de autorizaciones, intentos de pago ni la APK. Tuu sigue pausado. La validación de pagos reales continúa descartada.
