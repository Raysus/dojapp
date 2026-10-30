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
