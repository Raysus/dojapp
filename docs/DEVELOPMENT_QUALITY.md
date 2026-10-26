# Controles de calidad de desarrollo

El workflow `.github/workflows/deploy.yml` comprueba tipos, compilación, lint,
cobertura, operaciones PostgreSQL, navegador y seguridad. El despliegue depende
de `Test API`, `Test web`, `Test malware engine`, `Security checks` y
`Browser with real API and PostgreSQL`, además del resultado móvil cuando procede.

## Lint y tipos

`npm run lint:ci` en cada proyecto ejecuta ESLint con `--max-warnings=0`.
No quedan baselines ni excepciones de deuda previa. `lint:fix` del backend
aplica correcciones explícitamente; CI no modifica fuentes.

El backend activa `strict: true`, incluidos `strictFunctionTypes`,
`strictPropertyInitialization` y `useUnknownInCatchVariables`, además de
`noFallthroughCasesInSwitch`. Los campos obligatorios de DTO que completa Nest
usan asignación definida (`!`); los decoradores y el ValidationPipe siguen
validando los valores recibidos. No se asignan valores ficticios por defecto. Los controladores protegidos reciben
`AuthenticatedRequest`, que comparte los claims con la estrategia JWT.
Los tipos no reemplazan guards ni validación de entradas.

Los mocks declaran los campos del contrato que verifican. Los matchers de Jest
se importan desde `backend/test/matchers.ts` para no propagar `any` a estructuras
anidadas. `resolve-action.ts` permite dobles con resultado/promesa y rechazo
explícito, conservando el orden de sus efectos sin un `async` vacío.

## Cobertura

`npm run test:cov` mide y hace cumplir umbrales. Las fuentes sin pruebas también
cuentan; no se eliminan del informe para mejorar los porcentajes.

El backend tiene un mínimo global y umbrales separados para los guards de
permisos, login, asistencia, inscripciones y pagos, conexión de cuentas, configuración y conciliación financiera. Los
porcentajes exactos de cada dimensión están en `backend/package.json`.
Jest calcula el grupo global excluyendo los grupos con mínimos propios.

El frontend exige mínimos globales y controles específicos para guards,
borradores de asistencia y sincronización. Los valores están en
`frontend/vitest.config.ts`. El mínimo global es 37% de líneas, 36% de declaraciones,
33% de ramas y 31% de funciones. Documentos y autorizaciones familiares exigen
al menos 85% de líneas y 75% de ramas. Los guards deben tener 100% en las cuatro métricas.

Las nuevas regresiones verifican autorizaciones y documentos de inscripción,
verificación de correo, rechazo de accesos ajenos, reintentos de aprobación,
pagos familiares, confirmaciones duplicadas, devoluciones y conciliación.
La integración `test/operations-qa.cjs` comprueba la primera matrícula y el alta
manual de un menor sin suscripción previa, la aprobación repetida en paralelo
y el rollback de perfiles cuando no quedan cupos. Las comprobaciones del plan
usan la misma transacción que mantiene el bloqueo de la escuela, evitando
esperas contra sus propias claves foráneas.
Inscripciones exige al menos 80% de líneas y el servicio principal de pagos 57%;
el mínimo global de líneas, excluidos los grupos propios de Jest, es 36%.
Participación en clases, teoría y pagos familiares tienen mínimos propios de 95%
de líneas y declaraciones, 90% de ramas y 90% de funciones. En web, configuración
teórica y doble factor exigen 95% de líneas, declaraciones y funciones y 90% de
ramas; el panel de respuestas exige 85% de líneas y 80% en las otras métricas.
El validador del retorno QR y los guards mantienen 100% en las cuatro métricas.

Los mínimos parten de lo medido: la cobertura global todavía es limitada.
Protegen contra retrocesos y deben elevarse cuando se agreguen pruebas; no son
una certificación de calidad o ausencia de fallos. Los informes locales se
guardan en `coverage/`, ignorado por Git.

La validación del 24 de octubre pasó 627 pruebas de API y 311 de web. El informe
completo midió 39,64% y 33,21% de líneas, respectivamente; el porcentaje global
residual de Jest se calcula aparte, como se explica arriba. Las nuevas pruebas
cubren retención de privacidad, transporte FCM, registro y limpieza de listeners
nativos, navegación desde avisos y cambio/restablecimiento de contraseña.
Privacidad y transporte FCM alcanzaron 100% de líneas. Esas rutas tienen mínimos
propios de al menos 95% de líneas, además de los mínimos globales elevados.
Las fuentes pendientes siguen incluidas en la medición.

La ampliación del 26 de octubre pasó 717 pruebas de API (88 suites) y 397 de
web (86 archivos). La cobertura total de líneas pasó de 40,25% a 42,87% en API
y de 35,07% a 38,34% en web, incluyendo las fuentes sin pruebas. Los tres
servicios de participación, teoría y pagos familiares superaron 98% de líneas;
login, doble factor, configuración teórica y el gestor de pagos familiares
alcanzaron 100% de líneas. Estas cifras no implican cobertura completa de la
aplicación: los permisos, reintentos, conflictos, límites temporales y acciones
explícitas se verifican con casos concretos, y aún quedan otras áreas por cubrir.

El retorno QR acepta únicamente `/avisos#checkin=…&dojo=…` con token e identificador
válidos, sin parámetros adicionales ni destinos externos. Se conserva en el estado
de navegación del login, también tras una recarga y un desafío MFA; no se agrega
a sus consultas ni al almacenamiento persistente de borradores. La suite real
entra sin sesión, recarga el login, autentica y verifica la llegada explícita
contra PostgreSQL. La caducidad original del QR se mantiene.

## Navegador y PostgreSQL

`npm --prefix frontend run test:e2e` verifica contratos de interfaz con una API
simulada. Para el recorrido completo, instala Chromium y ejecuta desde la raíz:

```sh
npm --prefix frontend exec -- playwright install chromium
./scripts/test-browser-real.sh
```

El script crea un PostgreSQL desechable en un puerto aleatorio y lo elimina al
salir. La API aplica migraciones solo si la URL apunta a loopback y la base se
llama exactamente `dojirapp_browser_qa`. No se reutilizan cuentas operacionales.
La API usa JWT, guards, validación y Prisma reales. En modo `test` no carga `.env`;
se desactivan tareas automáticas. El transporte de correo se sustituye por un
buzón local en `frontend/.tmp/browser-mailbox.json` y Mercado Pago por un
proveedor simulado en memoria. No se envían correos ni se hacen cargos externos.
La misma función `configureApp` instala validación, filtros, CORS y cabeceras de
seguridad tanto en producción como en el servidor de pruebas.

Las pruebas verifican login, asistencia persistente en una sesión nueva,
borradores después de recargar, sincronización al reconectar y respuestas
401/403 de la API para anónimos, alumnos y profesores sin membresía.
También recorren el formulario público, la verificación por enlace del buzón
local, las etapas de revisión y aprobación del profesor y sus reintentos.
Un alumno inicia checkout desde la interfaz y la confirmación del proveedor
simulado persiste en la base real y se conserva al recargar. No se simulan los
endpoints de Dojirapp; estas pruebas no certifican un pago externo real.

La suite real compila producción y usa `vite preview`, con service workers
habilitados. Prepara la jornada, corta la red con Chromium, recarga y cierra y
reabre la página: el shell y los borradores deben seguir disponibles y llegar
a PostgreSQL al reconectar. No falsifica `navigator.onLine` ni devuelve una API
simulada. También comprueba carga, revisión y descarga privada de documentos
con rechazo de usuarios ajenos; notas de examen offline y confirmación online
antes de promover; y controles familiares en una vista Pixel 7. Esta vista no
certifica el teclado ni las notificaciones nativas de Android.

El worker solo guarda assets estáticos y rutas permitidas del shell, sin
consultas en sus claves. Excluye API y descargas privadas. Sus pruebas cubren
las cachés de otras aplicaciones, payloads push y enlaces de notificación
inválidos o externos. La fuente es `frontend/scripts/service-worker.js`;
`sync-mobile-release.mjs` genera `public/sw.js` antes de compilar y de ejecutar
las pruebas, para comprobar siempre el worker actual.

Cuando la cuota de almacenamiento de GitHub lo permite, los fallos conservan
capturas y trazas durante siete días en los artefactos
`browser-test-diagnostics` o `real-browser-test-diagnostics` de GitHub Actions.
La exportación de diagnósticos y cobertura es opcional: un fallo de cuota queda
como aviso y no sustituye ni desactiva las comprobaciones obligatorias de tipos,
lint, compilación, pruebas, cobertura y seguridad. Los artefactos de la APK
conservan su carácter obligatorio cuando se solicita esa compilación.
Los casos de red se ejecutan en serie para evitar interferencia de la emulación
de conexión entre contextos Chromium. La suite real guarda sus trazas en
`test-results-real/`, separada de `test-results/` de la suite con API simulada;
esto evita que una ejecución borre artefactos de la otra. Ejecuta ambos comandos
en serie durante la validación local. Los puertos 3309 y 4174 deben estar libres;
los servidores no se reutilizan.

## Dependencias y secretos

Dependabot revisa npm, GitHub Actions y las imágenes Docker semanalmente. Las
actualizaciones menores y de parche de npm se agrupan; las mayores se revisan
por separado. No hay fusión automática. Configuración:
`.github/dependabot.yml`; referencia: [opciones de Dependabot](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference).

CI ejecuta `npm audit --audit-level=high` para backend y frontend, incluidas las
dependencias de desarrollo. Fallan los avisos altos o críticos; los moderados y
bajos siguen siendo revisables en el informe completo.

`python3 scripts/scan-secrets.py` copia únicamente fuentes versionadas y nuevas
no ignoradas a una carpeta temporal; excluye `.env`, cachés y dependencias por
las reglas de Git. Usa la imagen oficial de [Gitleaks](https://github.com/gitleaks/gitleaks),
fijada por digest. Nunca muestra los campos Secret o Finding del informe.
`--self-test` debe detectar una credencial sintética antes del escaneo normal.

El archivo `.gitleaks.toml` solo exceptúa dos literales de pruebas conocidos;
deben coincidir tanto el archivo exacto como el valor exacto. No se excluyen
carpetas completas de pruebas. Este control escanea el estado actual del código,
no el historial Git completo. Un secreto real detectado requiere rotación,
aunque luego se quite del código.

## Estructura y revisión

Los formularios de alumno, material y evento del profesor viven en
`frontend/src/components/professor/`, con estado y props tipados. El panel
coordina sus solicitudes. La conexión de cuentas de pago y sus avisos están en
`fee-payment-accounts.ts`, separada de los cobros y de su configuración.
La conciliación de intentos reside en `fee-payment-reconciliation.ts`, con
mínimo propio de 95% de líneas y 85% de ramas. El formulario familiar está en
`ChildConsents.tsx`; la página coordina selección y navegación.
Esta separación puede continuarse por dominio; no sustituye una revisión de
reglas de negocio y concurrencia al modificar pagos o asistencia.

## Protección de main

La consulta de protección y rulesets a GitHub el 23 de octubre de 2026 devolvió
HTTP 403: el repositorio necesita un plan compatible para habilitar esas
funciones siendo privado. No se cambió su visibilidad ni se configuró una
protección que GitHub rechazó.

Cuando esté disponible, exigir los cinco checks indicados al inicio y una
revisión antes de fusionar, sin desactivar verificaciones para dependencias.
Mientras tanto, CI controla el despliegue, pero no puede garantizar el bloqueo
de fusiones en GitHub. El archivo de workflow por sí solo no impone esa regla.

## Validaciones que requieren otros entornos

El 24 de octubre de 2026 se comprobó Dojirapp 1.0.1 (paquete 2, shell remoto)
en un Samsung Galaxy S23 Ultra, Android 16, usando la escuela de ejemplo.
El teclado nativo conserva visibles correo y contraseña y la pantalla recupera
su altura al cerrarlo. La app mantiene sesión al volver del fondo y después de
cerrar su proceso y abrirla en frío. Se concedió el permiso Android, se obtuvo
registro FCM, se envió un aviso dirigido únicamente al dispositivo de prueba
y se confirmó su recepción y apertura de Dojirapp al tocarlo. Los datos ficticios
del visitante se eliminaron y el reposo del teléfono se restauró.

Estas comprobaciones no incluyen cierre y reapertura sin conexión en el teléfono,
entrega automática de cada tipo de aviso de negocio, ni pruebas físicas en iPhone.
El flujo offline completo sí se comprueba con Chromium y PostgreSQL desechable.
Tuu conserva el bloqueo
externo descrito en [TUU_PAYMENTS.md](TUU_PAYMENTS.md). Los cambios locales solo
se consideran publicados cuando se fusionan y el despliegue termina; subir una
rama o abrir un PR no confirma su publicación.


## Runtime y mantenedor

`.nvmrc`, los contratos `engines`, GitHub Actions y las imágenes de API, web y
gateway usan Node 24 LTS. Docker incluye `backend/.npmrc` antes de `npm ci`:
`install-links=true` es necesario para instalar las copias corregidas de
`braces` y `sprintf-js` desde el lockfile. Una actualización debe comprobar una
instalación limpia y construir las imágenes, además de las pruebas locales.

El mantenedor tiene pruebas Node de sesión ADMIN, CSRF, MFA, revocación, SSO,
auditoría persistente y UI. El instalador se prueba en directorios temporales.
CI además construye API y gateway y ejecuta
`scripts/test-mantenedor-isolated.py deploy` con red Docker interna, PostgreSQL
y volumen de auditoría desechables; verifica escrituras y persistencia tras
reiniciar el gateway. No monta volúmenes, secretos ni redes de producción.
El gateway no expone JWT al navegador y bloquea escrituras si no puede registrar
su auditoría previa.

La activación de SSO y telemetría en el VPS es una entrega independiente del
despliegue normal de API/web. Seguir `deploy/sso/README.md` y
`deploy/mantenedor-gateway/README.md`: integrar ambos repositorios externos,
provisionar el secreto y comprobar ingreso y revocación antes de recargar Caddy.

La entrega del PR #21 quedó fusionada y desplegada como `f0c4a99`. Se verificaron
gateway Node 24 sano, telemetría actual, rutas protegidas sin sesión y el adaptador
vigente en ambos sitios. El ensayo con imágenes reales y datos desechables pasó
64 comprobaciones de escrituras/persistencia y 48 de ingreso, pases de un solo
uso, asociación al sitio, cierre compartido y revocación de rol.

El monitor independiente está en `deploy/uptime-worker/`, separado del sondeo del
VPS. Su programación, comprobación del latido y manejo de alertas se describen
en [su guía](../deploy/uptime-worker/README.md). La revisión de los nueve PR de
dependencias está en [DEPENDENCY_REVIEW.md](DEPENDENCY_REVIEW.md).


## Actualización coordinada del 26 de octubre de 2026

Esta entrega migra el backend a Nest 12 y TypeScript 6 y activa las nuevas reglas
de React Hooks sin deshabilitarlas. Usa Node 24.9 o posterior de la rama 24; Jest
carga los paquetes ESM con `--experimental-vm-modules`. La dependencia obsoleta
`@types/bcryptjs` se elimina: bcryptjs ya incluye sus tipos.

El adaptador Redis anterior no declara compatibilidad con Nest 12. Se reemplaza
por almacenamiento atómico Lua con reloj Redis, claves hash y fallo cerrado.
`npm run test:redis` verifica 40 solicitudes concurrentes desde dos conexiones,
ventanas, bloqueos, separación de límites y caída del almacén. CI lo ejecuta
contra su propio Redis; no hay fallback silencioso a memoria en producción.

Los formularios reinician estado al cambiar su selección antes de mostrar otra
escuela/alumno; los relojes se actualizan mediante suscripciones y el PIN se
procesa desde eventos de teclado. Se conservan las pruebas de sincronización,
conflictos y límites existentes. Las pruebas nuevas cubren confirmaciones, QR,
diagnósticos y borradores teóricos; diez recorridos usan la API y PostgreSQL reales.

El trabajo integra las actualizaciones propuestas por Dependabot en #23, #24 y
#25. Sus PR originales no deben fusionarse aisladamente sobre esta migración.
Tras fusionar esta entrega, cerrar los que hayan quedado sustituidos o rebasarlos
si incorporan cambios nuevos. CI añade `Test malware engine` como requisito del
despliegue, con archivos sintéticos y sin datos de usuarios.
