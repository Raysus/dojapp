# Ampliaciones y gestión operativa

## Dónde se encuentran

- Escuela → Clases → Ciclos de entrenamiento. También enlazado desde Planes de clase.
- Escuela → Gestión → Inventario y Presupuestos. Caja enlaza a la comparación mensual.
- Escuela → Inscripciones → cada solicitud verificada: Documentos y Reserva de clase de prueba.
- Responsable de inscripción nueva: enlace recibido por correo → confirmar solicitud → Documentos. Al volver al enlace también ve la reserva de prueba coordinada por el profesor.
- Inicio/Familia → Comunicados → preferencias personales; profesor → cada comunicado → avisar por correo o notificación.
- Familia → Agenda familiar → Suscribir mi calendario con actualizaciones.

## Ciclos

Profesor e instructor pueden crear ciclos de una a 26 semanas para una clase semanal. Cada sesión contiene foco de trabajo y plan de clase opcional. El primer día debe corresponder al día del grupo. Se puede ajustar cada sesión, registrar su realización y observaciones, y archivar el ciclo.

«Aplicar planes al horario» asigna los planes a sesiones futuras disponibles mediante el mecanismo existente de `ClassPlanDay`. Omite sesiones pasadas, suspendidas, archivadas o sin plan. Usa el horario efectivo de las excepciones para no aplicar una clase que ya empezó hoy. No sustituye otro plan: si encuentra un conflicto, la transacción no aplica ningún cambio. Repetir una aplicación no duplica clases. Los cambios posteriores al ciclo no reemplazan planes ya aplicados; el profesor los ajusta desde la clase. Archivar un ciclo conserva lo ya aplicado.

Se muestran hasta 100 ciclos. Marcar una sesión como realizada no registra asistencia ni modifica grados u objetivos individuales. Estos planes son para el equipo docente.

## Inventario y préstamos

Hasta 250 artículos visibles por escuela, con categoría, cantidad utilizable total y estado/notas. Las unidades disponibles son el total menos todos los préstamos pendientes, sin depender del límite de historial mostrado. Al prestar se comprueba matrícula actual y disponibilidad dentro de una transacción que serializa la escuela y el artículo.

Cada préstamo conserva alumno responsable, instructor emisor, cantidad y fecha prevista de devolución. Se permiten devoluciones parciales con condición del material. La versión de unidades devueltas evita aplicar dos veces el mismo registro. Para corregir una entrega equivocada, se registra una devolución explicada y el préstamo correcto; no se borra el historial. Si vuelve material no utilizable, se devuelve y se ajusta el total utilizable con su motivo.

No se permite bajar el total por debajo de lo prestado ni archivar con devoluciones pendientes. Se conservan movimientos de registro inicial, ajustes, préstamos y devoluciones; se muestran hasta 200 préstamos abiertos y 100 movimientos recientes por artículo. Inventario no crea cargos ni gastos automáticamente.

## Presupuestos

El profesor define el presupuesto mensual de ingresos y gastos por las categorías existentes de Caja. Instructores pueden consultar. Los montos son CLP enteros; no se altera el porcentaje de Dojirapp ni los cálculos de pagos.

La comparación muestra planificado, realizado (movimientos PAID por occurredOn, igual base que Caja), pendientes y diferencia favorable. Un plan no definido se distingue de un presupuesto de cero. Diferencia favorable: ingreso real menos previsto; gasto previsto menos real. Alcance: una escuela y un mes. No duplica movimientos, no ejecuta pagos ni impone bloqueos a otros módulos. Incluye descarga CSV de categorías y cifras, sin notas personales. Las comisiones de tarjetas siguen en su informe específico.

## Documentos de inscripción

El responsable utiliza su enlace de correo verificado, aún vigente y con solicitud pendiente. Admite PDF, PNG y JPEG por firma de archivo, hasta 3 MiB por archivo, cinco activos y 15 en total contando reemplazos. Se guardan en PostgreSQL; no hay directorio público ni URL permanente. Los nombres se normalizan y la extensión corresponde al tipo detectado. Se descargan como attachment, con nosniff y sandbox; no se incrustan en el sitio. No se incorpora un servicio de análisis antivirus.

Solo el profesor de la escuela puede descargar y revisar los documentos: aceptado o necesita corrección (con explicación). El responsable puede retirarlos y cargar reemplazos. Se conservan los retirados hasta la purga de la solicitud, pero no se ofrecen para descarga normal. Revisión y aprobación se serializan con altas, retiros y la matrícula. Adjuntar/retirar después de marcar READY devuelve la solicitud a DOCUMENTS. No se puede marcar READY ni aprobar mientras haya adjuntos activos sin aceptar. Una solicitud sin adjuntos sigue el proceso habitual; no se inventan documentos obligatorios.

No modifica consentimientos: participación y lesiones siguen siendo obligatorios; imagen sigue siendo opcional. No se aceptan acuerdos por el usuario. La exportación de datos incorpora metadatos de los documentos propios. La purga vigente de solicitudes a 180 días elimina los documentos en cascada.

## Reserva de clase de prueba

El profesor reserva para una solicitud con correo confirmado y autorizaciones obligatorias vigentes, hasta 60 días adelante. Verifica día, horario efectivo, clase activa y ausencia de suspensión. Usa una reserva por solicitud y evita duplicar por RUT/fecha. Si el alumno ya está matriculado en la escuela, se usa el proceso normal de asignación de grupo.

Comparte capacidad con alumnos asignados y recuperaciones confirmadas. Reserva, revisión de recuperación y cambio de cupos usan el mismo bloqueo de ClassSlot; la promoción FIFO de recuperaciones cuenta las pruebas reservadas. La consulta de cupos también las descuenta. No permite archivar, cambiar día o bajar cupos si las reservas futuras quedarían fuera de las condiciones.

La reserva puede cambiarse de forma atómica o cancelarse; se liberan plazas y se promueven recuperaciones elegibles. Resolver la inscripción deja de contarla como reserva. Si una sesión se suspende después, la reserva permanece en el historial y el profesor debe reubicarla/cancelarla; se indica su indisponibilidad. No genera matrícula, asistencia ni cobros. Guardar solo la fecha en una etapa sigue siendo coordinación y no reserva plaza.

## Avisos por otros canales

Publicar sigue guardando el comunicado dentro de Dojirapp. El profesor puede solicitar avisos por correo y/o push posteriormente. No incluye SMS ni WhatsApp. Cada cuenta elige sus preferencias por escuela; ambas empiezan desactivadas. Correo requiere dirección propia confirmada y proveedor configurado; push requiere registrar un dispositivo mediante el flujo existente.

Se usa la audiencia original del comunicado y se vuelve a comprobar antes de cada envío: escuela, vínculo/matrícula vigentes, preferencia, correo actual verificado, profesor emisor vigente y comunicado activo. Se omiten cuentas demo y perfiles con correo gestionado. El mensaje externo es genérico: no copia textos del comunicado, nombres de menores ni datos médicos/financieros.

La cola persiste por comunicado/cuenta/canal y procesa lotes de 20 cada minuto, sin duplicar solicitudes de envío. Distingue en cola, enviando, aceptado por el canal, fallido y omitido. Recibir o aceptar un aviso no marca la lectura. Retirar un comunicado evita nuevos envíos, pero no retracta avisos ya emitidos.

Correos utilizan la misma clave de idempotencia de Resend en reintentos. Se limita la ventana a 20 horas y cinco intentos, dentro de las 24 horas documentadas por el proveedor. Un profesor puede reintentar fallidos recientes; no se reenvían los exitosos. Envíos en curso interrumpidos pueden retomarse dentro de esa ventana. Push conserva el mecanismo de deduplicación existente y entrega de mejor esfuerzo. No se promete entrega al dispositivo ni lectura.

Referencia del proveedor: https://resend.com/changelog/idempotency-keys y https://resend.com/blog/engineering-idempotency-keys.

## Suscripción de calendario

El apoderado crea un enlace privado de solo lectura para la agenda completa de sus hijos actualmente vinculados. Se reutilizan los mismos datos y autorizaciones de la agenda familiar. Incluye su horizonte móvil de clases/actividades/vencimientos; los filtros locales siguen aplicando solo a la copia descargada.

Token aleatorio de 256 bits, solo hash en DB, un enlace activo por cuenta, vencimiento de un año, revocación inmediata para futuras consultas. Crear otro revoca el anterior. El secreto solo se muestra al crearlo. Nunca se exporta el hash del token. Cada consulta vuelve a validar los vínculos y la revocación. Caddy ya oculta el parámetro token en logs; los errores de API también lo ocultan. Respuestas no-store y Referrer-Policy no-referrer.

El usuario incorpora la URL en un calendario compatible. La frecuencia de refresco depende de ese proveedor; revocar impide nuevas consultas pero no borra copias guardadas por terceros. No se crean suscripciones en cuentas de terceros automáticamente.

## Publicación y permisos

Migración aditiva `20261030120000_school_management`, sin semillas ni modificaciones a roles, MFA, tarifas o autorizaciones existentes. Los módulos nuevos reutilizan JWT y permisos por escuela; los datos de inventario, presupuesto y ciclos son del equipo docente. Las cuentas demo mantienen solo lectura.

Las operaciones nuevas requieren conexión. No se guardan documentos, URLs privadas ni decisiones de préstamo/reserva en colas locales. No se compila ni actualiza la APK en este alcance.
