# Acceso familiar e inscripción

## Accesos

- Profesor: Alumnos → Inscripciones (`/dojos/:dojoId/inscripciones`). Abrir/cerrar formulario, copiar enlace, descargar QR, revisar solicitudes verificadas y asignar grado al aprobar.
- Formulario: `/e/:slug/inscripcion`. Puede abrirse aunque la escuela no publique su página de presentación. La escuela debe habilitar las inscripciones y tener un profesor con correo verificado.
- Página pública de la escuela: botón de inscripción cuando el formulario está abierto.
- Apoderado: Mi familia → selector de alumno y escuela → Resumen, Material, Clases, Progreso, Pagos y Autorizaciones. Inscribir otro hijo reutiliza los datos de contacto de la cuenta cuando ha iniciado sesión.
- Ficha del alumno: Acceso y responsable. Solo el profesor responsable puede cambiar modalidad y responsable financiero; los instructores pueden consultar.

## Perfiles y dinero

- MANAGED: el niño tiene un perfil e historial, sin necesitar correo ni contraseña propios. No puede iniciar sesión ni recibir enlaces para recuperar una contraseña. La cuenta del adulto sigue siendo independiente y admite varios hijos.
- SHARED: alumno y apoderado tienen cuentas propias; los pagos y autorizaciones los gestiona el adulto responsable.
- INDEPENDENT: acceso propio del estudiante adulto. No se permite asignarlo a un menor con fecha de nacimiento conocida.
- Los perfiles gestionados usan un identificador interno de correo no entregable, oculto en las listas y fichas. No se envían correos a esa dirección.
- La modalidad no cambia el identificador del alumno ni sus grados, asistencia o pagos.
- El correo de una cuenta con acceso propio solo lo modifica su titular. Para habilitar acceso a un perfil que nunca tuvo correo se solicita un correo nuevo y se envía la invitación desde la ficha.
- Si la cuenta se usa en otras escuelas o como instructor, el profesor no puede cambiar sus datos de acceso globales desde una sola escuela.
- Un apoderado por alumno/escuela es responsable de pagos. La migración designa el primer vínculo existente, sin mover dinero ni cambiar mandatos externos.
- El adulto que autorizó un mandato puede cancelar su propio mandato mientras siga vinculado. Se exige cancelarlo antes de cambiar al responsable a otra persona. El responsable adulto también puede cancelar un mandato antiguo registrado a nombre del menor; no puede cancelar el de otro adulto. Los cobros y protección contra duplicados existentes se mantienen.

## Inscripción

1. Los textos de las tres autorizaciones son visibles desde el inicio, sin respuestas premarcadas.
2. El adulto completa datos del alumno, responsable, contacto de emergencia y restricciones relevantes opcionales.
3. Participación y lesiones deben aceptarse. Imagen es opcional; dejarla sin elegir significa no autorizarla.
4. Se envía una verificación al correo del responsable, con token aleatorio almacenado solo como hash y vencimiento de 48 horas.
5. Abrir el enlace no confirma automáticamente: muestra el alumno, la escuela y los textos/respuestas y exige confirmar.
6. Una solicitud con correo verificado queda pendiente de revisión. El profesor elige el grado y aprueba o rechaza. La matrícula, vínculo familiar y autorizaciones se crean en una transacción. La aprobación repetida no crea otro alumno.
7. El responsable nuevo recibe una invitación para definir su contraseña; quien ya tiene cuenta conserva su identidad, contraseña y segundo factor.
8. Un RUT ya registrado solo se reutiliza si el solicitante verificado es el alumno o ya está vinculado como su apoderado. Los conflictos se revisan sin crear duplicados ni apropiarse de otra cuenta.

## Autorizaciones y despliegue

- Catálogo vigente: PARTICIPATION, RISK_ACK e IMAGE_USE, versión `2026-10-16-family-v1`.
- Los perfiles existentes con fecha de nacimiento de menor quedan en modalidad compartida, manteniendo el acceso que ya tenían y reservando pagos y autorizaciones al adulto.
- Los registros antiguos se conservan; no equivalen a una aceptación de los textos nuevos.
- Las familias existentes deben responder las nuevas autorizaciones. Las nuevas inscripciones públicas están cerradas por defecto hasta que cada profesor las abra.
- El estado de participación se calcula con las decisiones vigentes: ACTIVE, PENDING_CONSENTS o SUSPENDED. Las dos obligatorias deben estar aceptadas.
- Las altas manuales e importadas quedan pendientes hasta registrar esas decisiones. Crear un perfil o asignarle grado inicial no autoriza la participación.
- Se controla presencia/tardanza, llamados/aprobaciones de examen e inscripción de alumnos en torneos. Se permite registrar ausencia y conservar el historial.
- Los controles de asistencia muestran el estado también en las copias preparadas para trabajar sin conexión. El servidor vuelve a comprobarlo al sincronizar.
- La revocación de una obligatoria suspende la participación y avisa al profesor. Revocar imagen no la afecta.
- Las decisiones conservan versión, texto, fecha, firmante y actor. El profesor puede registrar papel indicando al apoderado vinculado que lo entregó.
- Los materiales del apoderado se leen con las mismas restricciones de grado y escuela que el alumno; abrirlos no marca automáticamente aprendizaje completado. Medallas e historial familiar se limitan a la escuela del vínculo.
- Solicitudes sin verificar: retención de 14 días; solicitudes restantes: 180 días. Después de aprobar, las autorizaciones y ficha siguen en sus tablas propias. La copia de datos del titular incluye sus solicitudes, sin tokens.

## Comprobaciones de esta entrega

Compilación del servidor, tipos TypeScript y compilación web. Se actualizaron las pruebas existentes afectadas por el nuevo catálogo y dependencias; no se agregaron pruebas nuevas ni se ejecutaron suites localmente. El flujo existente de GitHub Actions ejecuta automáticamente las pruebas y la comprobación con PostgreSQL antes de desplegar. No se hicieron pruebas en teléfono ni pagos reales.
