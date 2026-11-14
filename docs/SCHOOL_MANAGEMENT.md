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

## Seguimiento delegado de inscripciones

En el **Mantenedor → Permisos**, el perfil **Revisión de inscripciones** permite asignar acceso a una escuela concreta. Otro administrador debe aprobar el permiso. Para permitir solo consulta, conserva «Consultar solicitudes de inscripción verificadas» y desmarca «Actualizar el seguimiento de inscripciones».

La persona autorizada entra a **Mis funciones → Gestión delegada → Inscripciones** y ve los nombres, etapas y fechas de las solicitudes verificadas pendientes. Con permiso de seguimiento puede marcar documentación pendiente, coordinar una fecha de prueba o dejar una solicitud lista para matricular tras las validaciones existentes. El profesor responsable conserva el control de reservas, la revisión de archivos y la decisión final. La vista delegada omite correos, teléfonos, RUT, datos de emergencia, fichas médicas y notas internas. Cada cambio de etapa queda auditado.

## Documentos exigidos y vencimientos

Inscripciones → Documentos solicitados por la escuela permite al profesor definir hasta cinco requisitos activos, con nombre, obligatoriedad y solicitud de fecha de vencimiento. Se archivan para retirarlos; no se eliminan los documentos ya recibidos. El alta de un requisito obligatorio devuelve las solicitudes pendientes READY a DOCUMENTS para revisarlas de nuevo. Las matrículas ya aprobadas se conservan.

El formulario público muestra primero las autorizaciones y luego los documentos solicitados. Tras confirmar su correo, el responsable elige el tipo de archivo e informa su vigencia cuando corresponde. Los archivos conservan límites, privacidad y revisión docente. Se distinguen documentos vencidos y próximos a vencer (30 días). No se aceptan archivos ya vencidos ni se matricula con documentos activos vencidos/sin aceptar o requisitos obligatorios sin un archivo aceptado y vigente. Esto gestiona documentación de la solicitud, no seguimiento de documentos después de matricular.

## Reserva familiar de clase de prueba

Inscripciones → Clases de prueba que pueden reservar las familias: el profesor habilita explícitamente los grupos adecuados. Inicialmente no hay grupos habilitados. Quitar un grupo de la oferta conserva sus reservas existentes.

Desde su enlace de inscripción confirmado, el responsable consulta horarios efectivos y cupos, reserva, cambia o cancela una prueba para la solicitud de ese enlace. No necesita crear una cuenta del menor. El servidor vuelve a comprobar vigencia del enlace, estado de la solicitud, autorizaciones y oferta, bajo el mismo bloqueo de escuela/clases del proceso docente. Conserva las prioridades de recuperaciones y el cupo compartido. Los enlaces no permiten acceder a otras solicitudes ni consultan alumnos del grupo. Las cancelaciones repetidas son idempotentes y liberan cupos para recuperaciones. Se conserva auditoría diferenciada de acciones familiares y docentes. Requiere conexión; las reservas no generan matrícula ni cobros.

## Plantillas de ciclos

Cada ciclo tiene «Guardar como plantilla»: nombre y referencia libre de edad, grado u objetivo. Guarda una copia del objetivo, focos semanales y referencias a planes de esa escuela. No copia fechas, notas de seguimiento ni sesiones realizadas. La biblioteca permite buscar, archivar y crear un ciclo con nombre, objetivo, grupo y fecha nuevos. La fecha debe corresponder al día del grupo; los planes activos se vuelven a validar al crear el ciclo. Las sesiones del nuevo ciclo se ajustan con el editor existente. Aplicar planes al horario sigue siendo una acción explícita. Archivar plantillas conserva los ciclos creados. Hasta 100 plantillas activas por escuela.

## Alertas de inventario

Inventario → Alertas del material calcula préstamos atrasados, unidades disponibles por debajo del mínimo y mantenimiento dentro de siete días o atrasado. Mínimo cero desactiva la alerta de stock de ese artículo; una fecha de mantenimiento vacía desactiva ese aviso. Tras revisar el material, el equipo actualiza la fecha y deja el motivo en la nota; el movimiento de ajuste conserva el registro.

Las alertas se consultan al abrir o actualizar el panel y después de cambios de inventario. Se cuentan todos los artículos activos; el panel muestra las primeras 100 alertas. «Revisar artículo» abre también artículos fuera de las primeras 250 filas del inventario general.

Cada profesor/instructor puede activar su propio resumen push, desactivado inicialmente. Un trabajador revisa entre las 09:00 y las 10:00 de Chile cada cinco minutos y usa la deduplicación existente para un aviso por cuenta/escuela/día. Requiere dispositivo registrado y permisos de notificación del flujo existente. Revalida rol y preferencia, omite demo y envía solo un texto genérico con enlace al inventario, sin nombres de alumnos ni detalles de préstamos. La entrega depende del dispositivo y disponibilidad del servicio; no se envían correos ni mensajes a las familias. Desactivar la preferencia detiene nuevos avisos. La exportación personal incluye esta preferencia y las fechas/tipos de documentos propios.

## Continuidad y operación de la escuela

### Renovación de matrícula

En **Inscripciones → Renovación de matrícula**, el profesor responsable define un nombre y las fechas de respuesta en horario de Chile. Se convoca a quienes ya están matriculados al guardar la temporada. La solicitud aparece en el inicio de Mi familia o Mi entrenamiento mientras el plazo esté abierto.

Un alumno adulto independiente o un apoderado adulto vinculado puede responder y cambiar su decisión durante el plazo. Para confirmar continuidad debe revisar sus datos de contacto y tener autorizaciones obligatorias vigentes y documentos obligatorios aceptados y vigentes para alumnos matriculados. Los requisitos se vuelven a verificar al guardar. Informar que no continuará registra la respuesta sin tramitar el retiro ni crear cobros. El profesor puede cerrar el plazo y consultar las respuestas de temporadas anteriores.

### Proyección de caja a 30 días

En **Caja**, la proyección muestra los cobros y gastos pendientes con vencimiento desde hoy hasta el día 29 siguiente, ambos inclusive, en horario de Chile. Usa movimientos ya registrados en pesos chilenos. Los vencidos y los que no tienen fecha se muestran aparte. Si se elige Organización, la proyección aplica el mismo alcance de sedes que Caja. El flujo previsto es el total por cobrar menos el total por pagar en ese período.

### Pases de clases por lote

En **Pases de clases → Operaciones por lote**, el profesor responsable puede asignar pases de 4 u 8 clases a varios alumnos o anular pases que aún no tengan clases usadas. Elige hasta 50 registros, revisa la lista y confirma una vez. El lote de asignación bloquea pases superpuestos para los alumnos seleccionados. Si cambian los datos que determinan la elegibilidad, la confirmación pide revisar la selección otra vez. La operación se aplica completa en una transacción, registra auditoría y permite reintentar el mismo envío si falla la conexión.

### Informes programados

En **Herramientas → Administración → Informes programados**, el profesor responsable puede activar un resumen semanal (lunes a domingo) y uno mensual (mes calendario). El primero cubre el período que está en curso cuando se activa. El sistema genera una copia al terminar cada período en horario de Chile. Incluye presencias, ausencias y cierres registrados, solicitudes con correo confirmado e inscripciones aprobadas. Se consultan en la aplicación, donde se muestran los 60 más recientes. Desactivar una frecuencia conserva su historial.

### Incidentes de clase

En **Herramientas → Enseñanza y clases → Incidentes de clase**, solo el profesor responsable de esa escuela puede consultar y registrar hechos, medidas y el último seguimiento. Evita nombres, RUT, diagnósticos y contactos. El caso queda abierto hasta que el responsable registre una resolución. Los casos cerrados se depuran a los 180 días del cierre. El registro general de actividad conserva el tipo de acción y quién la realizó, sin el contenido del incidente.

### Presupuestos y comparación entre escuelas
- **Gestión → Presupuestos** permite copiar categorías desde otro mes. Solo añade las que faltan: conserva las del destino y no crea movimientos ni modifica pagos.
- La proyección de hasta seis meses utiliza por categoría el mayor importe entre lo presupuestado y lo ya registrado (pagado + pendiente). Muestra ingresos, gastos y resultado mensual; no representa saldo bancario ni cobros garantizados. A partir de julio de 2099 se muestran únicamente los meses restantes de ese año.
- **Gestión → Comparar escuelas** incluye exclusivamente escuelas donde la cuenta tiene el rol local `PROFESSOR`. No crea permisos de organización ni da acceso por ser instructor en otra escuela.
- La matrícula muestra miembros actuales, con alumnos distintos al consolidar. La asistencia excluye hoy y los días futuros, deduplica sesiones y descuenta ausencias justificadas; solo usa registros existentes y alumnos actualmente matriculados. Caja conserva el criterio de fecha de registro, importes CLP y estado pagado/pendiente. No es una matrícula histórica ni una conciliación bancaria.

### Acompañamiento de alumnos
- **Seguimiento → Acompañamiento de alumnos** reúne señales de inicio irregular, inactividad y asistencia baja. Las señales dependen de lo registrado y deben confirmarse con la familia.
- El equipo docente asigna responsable, próxima revisión y acción; puede registrar contactos efectivamente realizados y consultar su historial. Abrir WhatsApp ya no marca un contacto por sí solo.
- Estados: por contactar, en acompañamiento y cerrado. El cierre registra retorno, pausa, retiro informado u otro resultado, sin dar de baja al alumno ni enviar mensajes automáticamente. La bandeja permite ver casos activos, revisiones vencidas y cierres.

### Documentos de alumnos matriculados
- **Inscripciones → Configuración** permite marcar un requisito para seguimiento posterior a la matrícula. Por defecto los requisitos anteriores no se activan para alumnos existentes.
- **Gestión → Documentos de alumnos**, solo para profesores responsables, permite activar requisitos existentes, consultar faltantes/vencidos/próximos a vencer (30 días) y revisar renovaciones. La aceptación de una nueva versión conserva la anterior como historial. Una renovación pendiente no invalida un documento aceptado aún vigente.
- Los apoderados adultos usan **Familia → Documentos**. Los alumnos adultos con perfil independiente lo encuentran en **Clases**. Los menores y perfiles gestionados pueden consultar; la subida y el retiro corresponden al apoderado adulto vinculado. El permiso y la matrícula se comprueban nuevamente en cada operación.
- Archivos PDF/JPG/PNG, hasta 3 MiB, comprobación de firma, descarga privada con autenticación y sin caché. Máximo de 200 versiones por alumno/escuela, con una subida pendiente por requisito. Retirar conserva metadatos e impide nuevas descargas de esa versión.
- Los archivos aceptados en una inscripción aprobada se preservan en el expediente del alumno: la migración recupera los aún disponibles de alumnos actualmente matriculados y las nuevas aprobaciones los copian antes de la limpieza de solicitudes. No recupera archivos que ya fueron eliminados.
- Las autorizaciones legales siguen su flujo independiente. La falta o caducidad de un archivo no bloquea automáticamente la participación ni modifica consentimientos.
- Los avisos son **opcionales, desactivados inicialmente** y requieren notificaciones del dispositivo habilitadas. Se revisan entre 09:00 y 10:00 de Chile y se deduplican por cuenta/escuela/día. Son genéricos, sin datos personales ni contenido de documentos; no se envían a cuentas demo. Los alumnos pendientes de revisión no reciben un aviso de faltante por ese requisito mientras esperan respuesta.

### Solicitudes de cambio de grupo
- **Familia → Clases → Cambiar de grupo** o **Alumno → Clases** permite solicitar un cambio de grupo actual a uno no asignado, con motivo. En menores o perfiles gestionados solicita el apoderado adulto. Solo admite una solicitud pendiente por alumno/escuela; la familia puede cancelarla antes de revisión.
- **Gestión → Cambios de grupo** permite al equipo docente aprobar o rechazar con respuesta. Aprobar es inmediato y comprueba nuevamente matrícula, vínculo del solicitante, autorizaciones obligatorias vigentes, asignación original, clases activas, lista de espera y capacidad futura incluyendo recuperaciones confirmadas y pruebas verificadas reservadas.
- La revisión bloquea las clases de la escuela en orden estable y aplica el cambio en una transacción. No permite adelantar una lista de espera del grupo destino. Al liberar una plaza en origen se promueve al primer alumno activo en espera únicamente si las reservas futuras también lo permiten; las recuperaciones siguen el mecanismo existente. Si falla una condición, no se aplica el cambio y la solicitud queda pendiente para coordinación.
- Se conserva la asistencia histórica; no se crean cargos, pagos ni mensajes externos. Cada gestión queda registrada para auditoría.

Estas herramientas necesitan conexión. No alteran los permisos generales, MFA, comisiones de pagos ni el estado pausado de Tuu.
