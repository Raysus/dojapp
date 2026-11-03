# Permisos por acción y ámbito — análisis de implementación

Fecha de revisión: 29 de octubre de 2026. Fuentes: código de Dojirapp, gateway del mantenedor y adaptador SSO de OIKKA e Isshin.

## Decisión

Separar identidad, función y autorización. UserRole sirve para la identidad global; DojoMembership mantiene el vínculo docente o estudiantil local; SchoolFunctionGrant conserva coordinación, auditoría y jueces de torneo existentes. ScopedAccessGrant añade capacidades académicas explícitas con alcance de organización o de dojo. Ser representante de una organización no concede automáticamente todas estas facultades.

El nombre de un perfil es una plantilla de selección, nunca una autorización por sí solo. Cada usuario puede tener varias asignaciones. Su acceso se calcula con las membresías y asignaciones vigentes; los permisos adicionales no revocan poderes que ya proceden de una membresía docente propia.

## Caso del director

Un director de la organización A puede recibir los checks de directorio, mesa académica y evaluación para A. Ve el directorio básico de los dojos que pertenecen actualmente a A y puede resolver sus convocatorias existentes. No obtiene caja, deudas, fichas médicas, documentos, configuración, gestión de equipos ni permiso para delegar otras autorizaciones.

Para un examen puntual se utiliza el mismo mecanismo con ámbito de un solo dojo y vencimiento. Para un observador se marcan directorio y lectura de mesa, sin evaluación. La asociación dojo-organización se consulta en la base: cambiar la organización cambia el alcance real; no se acepta un organizationId enviado por el cliente para autorizar una acción sobre otro dojo.

## Catálogo inicial conectado

- dojo.directory.read: nombre, identificador, estilo y organización de los dojos autorizados. No usa `/dojos/mine`, que también incluye gestión y facturación.
- exam.board.read: convocatorias pendientes, alumno, grado y pauta. La superficie académica omite correo y notas privadas.
- exam.result.write: evaluar una convocatoria vigente. Requiere las dos lecturas anteriores y mantiene controles de teoría, consentimiento, participación, progresión de grado, concurrencia e idempotencia.

El catálogo acepta únicamente acciones conectadas a controles reales del servidor. No se muestran checks decorativos de caja, usuarios o documentos que ningún endpoint haga cumplir.

## Implementación

- Editor: Mantenedor → Permisos y alcances. Buscar cuenta, elegir plantilla, organización o dojo, checks, vencimiento y motivo. Comprobar permisos sin guardar. Crear y revocar requiere ADMIN actual.
- Director/examinador: Dojirapp → Mis funciones → Espacio académico (`/academico`). Directorio limitado y evaluación en una superficie separada.
- Persistencia: ScopedAccessGrant impone exactamente uno de organizationId/dojoId; registra creador, motivo, vencimiento y revocación. Sin migración automática de personas a perfiles nuevos.
- Validación: denegación por defecto, cuenta independiente adulta y verificada; acuerdo vigente al ejercer funciones delegadas. No se aceptan nombres arbitrarios de permisos.
- Cambios de rol: JwtStrategy usa el rol actual de la base en cada petición; un JWT emitido cuando alguien era ADMIN no conserva ese privilegio tras ser degradado.
- Concurrencia: al confirmar un examen se vuelve a comprobar acceso dentro de la transacción. Se bloquean para lectura usuario, membresía y concesión; una revocación concurrente no puede pasar inadvertida entre la comprobación y el cambio académico.
- Revocación: invalida esta concesión para nuevas operaciones; una transacción ya autorizada termina antes de confirmarse la revocación. Una actualización posterior no puede reutilizar la concesión revocada.

## Auditoría por fuente

- Gateway: conserva accesos, escrituras administrativas y resultados. Una escritura nueva se bloquea si no puede iniciar auditoría.
- Políticas: creación y revocación se registran en AccessPolicyEvent dentro de la misma transacción que el cambio.
- Dojirapp: las operaciones que ya emiten AuditEvent, incluidos resultados de examen, se consultan junto a los cambios de permisos en Auditoría de la aplicación. Esta vista no inventa cobertura universal de todos los controladores ni reconstruye el pasado.
- OIKKA e Isshin: el adaptador SSO inicia un evento central antes de las escrituras de noticias, medios, eventos y cuenta que atraviesan sus rutas instrumentadas. Finaliza con el estado HTTP. La identidad se toma de la sesión central consumida, no del propietario local usado como compatibilidad por el panel.
- Operación interrumpida o confirmación perdida: queda pendiente/sin confirmar; no se presenta como éxito. No se guardan cuerpos, contraseñas, tokens ni parámetros de consulta.

## Comprobaciones de aceptación

1. Director de A: puede listar A, consultar mesa y evaluar dentro de A; no puede consultar caja ni documentos de esos dojos.
2. Director de A: no ve ni evalúa B. Sustituir un ID en la URL no amplía el ámbito.
3. Observador: no puede enviar resultados aunque construya la llamada HTTP manualmente.
4. Examinador invitado: acceso limitado al dojo y a la vigencia; revocación y vencimiento cierran su acceso.
5. Cuenta gestionada, menor, no verificada o sin acuerdo vigente: no obtiene acceso delegado efectivo.
6. El examinador solo resuelve convocatorias existentes, usando su ID y versión; no administra pautas ni convoca otros alumnos por ese permiso.
7. El resultado conserva reglas de notas, teoría, consentimiento y promoción; reintentos usan requestId.
8. El usuario delegado no recibe acceso al mantenedor por ser director. La administración global sigue separada.
9. Cambios concedidos/revocados tienen actor, fecha, ámbito y acciones; un fallo de auditoría de la transacción impide guardar el cambio.
10. Los portales no ejecutan la escritura si no pueden iniciar su auditoría central; sin confirmación se conserva incertidumbre.

## Evolución posterior

Extender el catálogo por módulos con pruebas de aislamiento antes de conectar cada check: finanzas, atención, documentos y edición de equipo. Para delegar operación del mantenedor a personas sin ADMIN hay que reemplazar sus guardias globales por capacidades de administración específicas tanto en gateway como en API; otorgar ADMIN y esconder botones no es una implementación válida.

Incorporar después límites por convocatoria, doble revisión para concesiones sensibles, alertas sobre denegaciones repetidas y políticas de retención por fuente. La auditoría debe especificar su cobertura y no afirmar que una lectura o un controlador aún no instrumentado quedó registrado.

## Validación realizada

La compilación del backend y frontend finalizó correctamente. Pasaron 26 pruebas de servicios y 42 de gateway, interfaz y SSO. El entorno Docker aislado ejecutó otras 97 comprobaciones con una base desechable, sin conectar datos ni credenciales de producción: aislamiento por organización, observación sin evaluación, gestión y finanzas denegadas, resolución real de examen, respuesta sin notas privadas ni correos, reintento idempotente, revocación y persistencia de auditoría después de reiniciar. También verificó que un JWT con una antigua declaración ADMIN no conserve ese acceso tras cambiar el rol real.

No se crearon asignaciones para personas reales durante la validación. Las pruebas repetibles están en `scripts/test-mantenedor-isolated.py` y `deploy/mantenedor-gateway/test-writes.mjs`.

En producción se verificó el login v9, la denegación sin sesión de los nuevos endpoints y el bloqueo público de las rutas internas. Se restauró además la integración SSO que una sincronización de los portales había desconectado; sus scripts de despliegue ahora ejecutan el instalador después de sincronizar y antes de construir para conservar el login central y su auditoría.

## Reintegración del 30 de octubre de 2026

El mantenedor v9 y la migración estaban instalados, pero las publicaciones posteriores de la rama estable habían omitido los módulos aún no integrados. Esta entrega incorpora todo el bloque al historial del repositorio: controladores, migración, permisos, vista académica, auditoría y adaptador SSO. El despliegue rechaza un paquete que no incluya el controlador, servicio, migración o pantalla académica, antes de modificar los servicios activos.

Se incorpora la aceptación personal del acuerdo para una cuenta adulta, independiente y verificada con asignación únicamente académica. `Mis funciones` informa estas asignaciones y permite acceder al acuerdo sin cambiar el rol principal. La pantalla académica distingue carga, errores, directorio y observación; no muestra resultados antiguos al cambiar de escuela y conserva el identificador de un envío cuya respuesta se perdió.

Validación de esta reintegración: controles generales de tipos, lint, pruebas y compilaciones; 42 pruebas del gateway/interfaz/SSO; 103 comprobaciones HTTP con PostgreSQL y volúmenes desechables; pruebas específicas de cambios de rol, aceptación del acuerdo y ausencia de acceso a gestión privada. La prueba de desconexión de Chromium se ejecuta en un proyecto separado para que su emulación de red no cancele solicitudes de los demás contextos.

## Ampliación del 30 de octubre: gestión, aprobaciones y alertas

El usuario indicó expresamente «sin asignaciones por ahora». Esta entrega agrega capacidades y controles, sin conceder accesos a personas reales.

El catálogo incorpora diez acciones efectivas: directorio, lectura y resolución de exámenes, consulta financiera, consulta de integrantes, lectura/descarga/revisión documental y lectura/edición del equipo. Director y Examinador conservan únicamente los tres permisos académicos; las plantillas de consulta financiera, revisión documental y coordinación de equipo son independientes. Los permisos se suman a las membresías vigentes y no alteran el rol global.

La gestión delegada se utiliza desde Mis funciones → Gestión delegada (`/gestion-delegada`). Los endpoints están separados de las rutas originales de gestión docente. Finanzas permite consultar movimientos paginados por mes, sin cuentas ni credenciales de proveedores. Integrantes muestra nombre, correo y rol en la escuela, sin fichas médicas ni edición global de cuentas. Equipo permite agregar cuentas docentes existentes como INSTRUCTOR o retirar instructores; no crea cuentas, no modifica responsables PROFESSOR, no envía invitaciones y exige reasignar las clases vigentes antes de retirar a alguien. Los cambios se autorizan de nuevo dentro de la transacción y emiten auditoría de dominio.

Documentos separa los checks de metadatos, descarga y revisión. Conserva los controles existentes de matrícula, documento retirado, versión, vencimiento y análisis antimalware. Pedir una corrección exige explicación. El permiso de descarga no se deduce del permiso de consulta; los bytes y las notas privadas no aparecen en el listado.

Las nuevas solicitudes que incluyen evaluación de exámenes o permisos de gestión son PENDING. Solo otro ADMIN actual puede aprobarlas; el solicitante y el beneficiario no pueden autoaprobar. El registro y la activación se confirman en una misma transacción. Una solicitud rechazada, vencida, revocada o pendiente no concede acceso. Se conservan las asignaciones previas como APPROVED, sin añadirles acciones nuevas. La aprobación sensible requiere que exista un segundo administrador autorizado; esta entrega no crea uno.

Una asignación puede limitarse a una convocatoria concreta, con ámbito de dojo y vencimiento obligatorios. La convocatoria debe pertenecer al dojo y estar pendiente al solicitar y aprobar. La mesa filtra las convocatorias visibles y devuelve permiso de resolución por fila. Una asignación para un examen no autoriza la evaluación de otro aunque se manipulen los identificadores. La resolución vuelve a comprobar la concesión y el identificador dentro de la transacción, conservando idempotencia, versión, consentimiento, teoría y progresión.

El diario HTTP registra las escrituras autenticadas y las lecturas sensibles de las rutas de autorización, documentos, finanzas, pagos, alumnos, equipo y administración. Registra actor, plantilla de ruta, dojo cuando está disponible, método, estado y resultado. Inicia el registro antes del controlador; un fallo inicial bloquea la operación. Termina con la respuesta HTTP y conserva PENDING/UNKNOWN si no se puede confirmar el resultado. No almacena cuerpos, cabeceras, consultas, contraseñas, tokens ni contenido de archivos. No sustituye los eventos de negocio ni afirma auditar tareas internas o webhooks anónimos que no atraviesan un controlador autenticado.

Las denegaciones 403 de cuentas autenticadas generan un diario y un contador persistente. Cinco denegaciones de la misma cuenta, ruta y dojo en una ventana fija de diez minutos abren una alerta. El mantenedor muestra las alertas y permite reconocerlas conservando su historial. No se envían correos ni mensajes externos. Se conservan 730 días los diarios HTTP y las alertas reconocidas; los contadores se eliminan pasadas 24 horas. Las alertas abiertas permanecen hasta su atención.

La auditoría de aplicación combina decisiones de permisos, eventos de dominio y diario HTTP con paginación estable. Las escrituras en portales continúan usando su auditoría central SSO.

Validación de esta ampliación: 1.004 pruebas del backend completadas (las pruebas TCP del escáner se ejecutaron con permiso para abrir el puerto local), 43 pruebas de gateway/SSO/interfaz y seis recorridos de Chromium móvil. Tipos, compilaciones y lint de los archivos modificados pasaron. El entorno HTTP desechable completó 156 comprobaciones, incluyendo aprobaciones, rechazo, revocación, convocatoria limitada, gestión aislada, documentos, equipo, alertas y persistencia. En producción se verificaron las diez acciones del catálogo, las tres acciones exclusivas del perfil Director, las rutas privadas sin sesión y la disponibilidad del APK publicado. Los recuentos permanecieron en 27 cuentas, dos dojos, 12 organizaciones, 14 membresías y cero asignaciones adicionales. Se guardó un respaldo privado verificado antes de activar `access-v11-20261030T232604Z`.
