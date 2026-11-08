# Dojirapp: guía de desarrollo, despliegue y recuperación

Manual para operar sin depender de este chat. Actualizado el **26 de octubre de
2026** con las nuevas funciones y procedimientos de esta entrega. La verificación
inicial del servidor se hizo sobre `main` **e2ba9b5**. El 26 se comprobaron una copia
completa cifrada, su restauración aislada y el antivirus privado. Las funciones
nuevas llegan al servicio después de fusionar su PR y completar el despliegue.
Vuelve a comprobar versiones y salud antes de una intervención futura.

Esta guía no contiene contraseñas ni sustituye tu gestor de credenciales.
Consérvala junto con una copia del código y un respaldo cifrado fuera del VPS.
También está disponible como [PDF imprimible](../output/pdf/guia-operacion-dojirapp.pdf)
y [HTML sin conexión](../output/pdf/guia-operacion-dojirapp.html). Para copiar
comandos, usa preferentemente Markdown o HTML y conserva sus saltos de línea.
Las instrucciones habituales se pueden seguir en orden. Las secciones de
recuperación cambian datos o infraestructura: se usan ante un incidente concreto,
después de identificar la causa y preparar un respaldo.

## Índice

1. [Orientación rápida](#1-orientación-rápida)
2. [Cómo funciona el sistema](#2-cómo-funciona-el-sistema)
3. [Accesos y archivos que debes conservar](#3-accesos-y-archivos-que-debes-conservar)
4. [Preparar tu equipo](#4-preparar-tu-equipo)
5. [Ejecutar una copia local](#5-ejecutar-una-copia-local)
6. [Trabajar en el backend](#6-trabajar-en-el-backend)
7. [Trabajar en el frontend y el modo offline](#7-trabajar-en-el-frontend-y-el-modo-offline)
8. [Modificar la base de datos](#8-modificar-la-base-de-datos)
9. [Comprobar cambios antes de publicarlos](#9-comprobar-cambios-antes-de-publicarlos)
10. [Git, PR y fusión](#10-git-pr-y-fusión)
11. [Despliegue automático y verificación](#11-despliegue-automático-y-verificación)
12. [Despliegue manual de emergencia](#12-despliegue-manual-de-emergencia)
13. [Configurar servicios y credenciales](#13-configurar-servicios-y-credenciales)
14. [Mantenedor, SSO y sitios externos](#14-mantenedor-sso-y-sitios-externos)
15. [Android, iOS y pruebas en teléfono](#15-android-ios-y-pruebas-en-teléfono)
16. [Respaldos y ensayo de restauración](#16-respaldos-y-ensayo-de-restauración)
17. [Recuperar una base sin sobrescribir la actual](#17-recuperar-una-base-sin-sobrescribir-la-actual)
18. [Volver a una versión anterior del código](#18-volver-a-una-versión-anterior-del-código)
19. [Monitor externo y alertas](#19-monitor-externo-y-alertas)
20. [Resolver incidentes frecuentes](#20-resolver-incidentes-frecuentes)
21. [Reconstruir el servicio en otro VPS](#21-reconstruir-el-servicio-en-otro-vps)
22. [Rutina de mantenimiento](#22-rutina-de-mantenimiento)
23. [Registro de intervención y referencias](#23-registro-de-intervención-y-referencias)

## 1. Orientación rápida

**Si todo funciona y quieres cambiar la aplicación:** prepara una copia local,
crea una rama, modifica el código, ejecuta las comprobaciones, abre un PR, espera
CI verde y fusiónalo. GitHub publica `main`. El despliegue termina únicamente
cuando el trabajo `Deploy Dojirapp` está aprobado y la versión del servidor
coincide con el commit esperado.

**Si la aplicación no funciona:** comienza por los comandos de lectura de esta
sección y por la sección 20. Identifica si falla el dominio, la web, la API, la
base o un proveedor. Reinicia solamente el servicio cuya causa hayas entendido.

**Si se perdieron datos:** detén las operaciones afectadas, conserva el estado
actual y usa las secciones 16 y 17. Volver a código antiguo no recupera filas
borradas. Restaurar una copia tampoco recupera las operaciones posteriores a ella.

Desde **tu equipo**, con acceso a Internet:

```bash
curl --fail --silent --show-error --max-time 20 https://dojirapp.cl/api/health
curl --fail --silent --show-error --max-time 20 --output /dev/null \
  --write-out 'web HTTP %{http_code}\n' https://dojirapp.cl/
```

Se espera `{"status":"ok"}` y `web HTTP 200`. El primer endpoint solo confirma
que responde la API; **no comprueba PostgreSQL ni pagos, correos o notificaciones**.

Desde una terminal **dentro del VPS**, como operador autorizado:

```bash
cd /opt/dozai
docker compose ps
docker compose exec -T dojirapp-api cat RELEASE
df -h / /opt/dozai
free -h
```

Se esperan los servicios en ejecución y PostgreSQL, Redis y gateway sanos.
`RELEASE` identifica el código ejecutado, no necesariamente la última rama de Git.
El despliegue comprobado al redactar esta guía es `e2ba9b5`.

Los ejemplos usan Bash en Linux. **LOCAL** significa tu equipo; **VPS** significa
la sesión SSH remota. No pegues un bloque del VPS en la carpeta local ni viceversa.
`NUMERO_PR`, `ID_EJECUCION`, `COMMIT_SANO`, `FECHA` y `TU_CLAVE` son valores que debes
sustituir; no son nombres reales ni contraseñas proporcionadas por el manual.
Ejecuta un bloque por vez y revisa su resultado antes de continuar.

## 2. Cómo funciona el sistema

El **frontend** es la interfaz: React 19 y TypeScript, compilados por Vite.
Nginx sirve sus archivos. El **backend** es la API NestJS 12: recibe peticiones,
valida entradas, autentica, comprueba permisos y ejecuta reglas de negocio.
Prisma 6 conecta esa API con **PostgreSQL 16**, donde persisten cuentas, escuelas,
asistencia, pagos y documentos guardados en la base.

```text
Navegador o shell Android
          |
     dojirapp.cl
          |
 Cloudflare: DNS, proxy y TLS público
          |
 Caddy en el VPS: HTTPS y encaminamiento
          |-- /api/* -> API NestJS -> PostgreSQL
          |                     -> Redis / proveedores externos
          |-- demás rutas -> Nginx -> interfaz React

mantenedor.dojirapp.cl -> gateway administrativo -> API / SSO / auditoría
Cloudflare Workers -> monitor independiente y almacén de respaldos cifrados
```

En desarrollo la API escucha en `http://localhost:3000`, la web en
`http://localhost:5173` y PostgreSQL se publica en `localhost:5434`. En producción
la API se consulta por `https://dojirapp.cl/api`: Caddy quita `/api` antes de
reenviar. Por eso `/health` es la ruta local y `/api/health` la pública.

**Redis 7** guarda sesiones de los sitios externos y límites de solicitudes;
usa contraseña y volumen persistente. PostgreSQL y Redis no deben tener sus
puertos públicos en el VPS. Los puertos 80 y 443 corresponden a Caddy. La política
de firewall admite el proxy Cloudflare y debe conservarse al reconstruir el host.

El servidor comprobado es **AlmaLinux 9.8**, zona **America/Santiago**, en
`192.141.169.43`. El conjunto Compose está en `/opt/dozai`, compartido con OIKKA
e Isshin. Un cambio global de Caddy, Redis o Docker puede afectar esos sitios.

Archivos que sirven como mapa del proyecto:

- `backend/src/`: módulos de API; `backend/prisma/schema.prisma`: estructura de datos;
  `backend/prisma/migrations/`: historial SQL.
- `frontend/src/`: páginas, componentes, servicios, permisos y almacenamiento local.
- `frontend/scripts/service-worker.js`: fuente de la caché offline.
- `packages/domain/`: reglas y tipos compartidos.
- `.github/workflows/deploy.yml`: pruebas y publicación automática.
- `scripts/deploy-dojirapp*.sh`: envío, bloqueo de concurrencia y activación.
- `deploy/docker-compose.yml`, `deploy/Caddyfile`: referencias de infraestructura;
  la copia activa está en `/opt/dozai`.
- `deploy/server/`: fuentes de respaldos y telemetría; `deploy/uptime-worker/` y
  `deploy/backup-worker/`: servicios independientes de Cloudflare.

## 3. Accesos y archivos que debes conservar

Antes de necesitar una recuperación, confirma que puedes entrar personalmente a:

- **GitHub**, repositorio privado `Raysus/dojapp`, con segundo factor y recuperación.
- **Proveedor del VPS**, consola de emergencia, facturación y acceso SSH.
- **Registrador del dominio y Cloudflare**, zonas DNS, Workers, KV y correo entrante.
- **Resend**, dominio remitente y correo transaccional saliente.
- **Firebase**, proyecto y configuración Android para notificaciones FCM.
- **Mercado Pago**, aplicación, credenciales y configuración de notificaciones.
- **Google Play y Apple**, si distribuyes por sus tiendas; sus altas no las crea Git.
- **Cuenta ADMIN de Dojirapp**, segundo factor y códigos de recuperación.

En tu gestor de credenciales registra el propietario de cada cuenta, su correo de
recuperación, método MFA y ubicación de sus copias de seguridad. Conserva una
segunda vía de acceso al VPS fuera de SSH antes de cambiar firewall o autenticación.

Material crítico **fuera del repositorio y fuera del VPS**:

- Copia cifrada de `/opt/dozai/.env`, con JWT, MFA, correo, pagos y claves de Redis/DB.
- `/opt/dozai/secrets/mantenedor-sso` y certificados/claves de
  `/opt/dozai/caddy-certs/`.
- Frase de cifrado de respaldos: en el VPS está en `/root/.db-backup-passphrase`.
  **Sin esa frase, el archivo `.gpg` no permite recuperar la base.**
- Token del almacén externo: `/root/.backup-upload-token`; corresponde al secreto
  `UPLOAD_TOKEN` del worker de respaldos.
- Clave SSH privada autorizada. En este equipo se usa
  `/home/raul/.ssh/oracle_santiago`; no es una ruta universal para otro ordenador.
- Keystore Android, alias, contraseñas y configuración Firebase, si existen.
- Copias consistentes de volúmenes del mantenedor, sitios externos y Redis.

GitHub guarda `DEPLOY_SSH_KEY`. Para móvil, el workflow reconoce
`GOOGLE_SERVICES_JSON`, `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS` y `ANDROID_KEY_PASSWORD`. Puedes comprobar **sus nombres**, sin
mostrar valores, en Settings → Secrets and variables → Actions o con:

```bash
gh secret list --repo Raysus/dojapp
```

La copia SQL de Dojirapp **no incluye** el `.env`, la frase GPG, claves privadas,
los volúmenes externos ni la auditoría SQLite del mantenedor. Tener Git y una
copia de la base no basta para reconstruir todos los servicios.

## 4. Preparar tu equipo

Necesitas Git, Node.js **24.9 o posterior de la rama 24**, npm, Docker con Compose v2, Python 3 y herramientas
comunes de terminal (`curl`, `rsync`, `ssh`, `openssl`). Para automatizar GitHub,
instala su CLI `gh`. Para el móvil se requieren además Java 21 y Android SDK 36.
Los comandos de esta guía no requieren que Codex esté instalado.

LOCAL, al preparar una copia nueva:

```bash
git clone git@github.com:Raysus/dojapp.git
cd dojapp
git switch main
git pull --ff-only
```

Si usas nvm, `nvm install` y `nvm use` leen `.nvmrc`. Comprueba:

```bash
node --version
npm --version
git --version
docker --version
docker compose version
python3 --version
gh auth status
```

Node debe mostrar `v24...`. No sustituyas Node por una versión mayor porque parezca
más reciente: los contratos actuales exigen `>=24 <25`. Si Git no puede clonar,
configura tu acceso GitHub por SSH o HTTPS; `gh auth login` es la entrada de la CLI.

Los secretos `VITE_*` no existen como tales: **toda variable `VITE_*` puede terminar
visible en el navegador**. Nunca pongas ahí credenciales de DB, correo o pagos.
Las URLs públicas sí corresponden a esa configuración.

## 5. Ejecutar una copia local

LOCAL, desde la raíz del repositorio, crea los `.env` **solo si no existen**:

```bash
test -f backend/.env || cp backend/.env.example backend/.env
test -f frontend/.env || cp frontend/.env.example frontend/.env
```

Edita `backend/.env`. Usa tu base de desarrollo, no una URL de producción:

```dotenv
DATABASE_URL=postgresql://postgres:postgres@localhost:5434/dojapp
PORT=3000
HOST=0.0.0.0
JWT_SECRET=REEMPLAZAR_POR_UN_VALOR_LOCAL_ALEATORIO
TRUST_PROXY=false
```

Puedes generar el valor JWT con `openssl rand -hex 32` en una terminal privada.
El ejemplo no es una clave válida para producción. En `frontend/.env`:

```dotenv
VITE_API_URL=http://localhost:3000
```

Elimina o comenta la URL ficticia `VITE_API_URL_PRODUCTION` que trae la plantilla.
Si quieres compilar un cliente local en modo producción, asígnale expresamente
`http://localhost:3000`; esa variable tiene prioridad en los builds de producción.
No dejes `api.tudominio.com` como destino de una prueba.

Para ensayos locales sin servicios reales, deja sin configurar correo, Mercado
Pago y Firebase. No copies el `.env` del VPS a tu entorno de trabajo cotidiano.

Instala y prepara:

```bash
npm run db:up
npm --prefix backend ci
npm --prefix frontend ci
npm --prefix backend run deploy:migrate
npm --prefix backend run seed:catalog
```

`npm ci` instala exactamente el lockfile y limpia `node_modules`. No borres
`package-lock.json` para ocultar conflictos. El catálogo crea datos de referencia
como estilos y grados; no da acceso ADMIN ni crea toda una escuela operativa.

Abre dos terminales LOCAL en la raíz. En una ejecuta `npm run backend:dev`; en la
otra, `npm run frontend:dev`. Abre `http://localhost:5173` y comprueba
`curl --fail http://localhost:3000/health`. Detén cada proceso con Ctrl+C.
`docker compose stop postgres`, desde la raíz local, detiene la base y conserva
el volumen para otro día.

**Datos de demostración opcionales:** únicamente con `DATABASE_URL` local y una
base de ensayo puedes ejecutar `npm --prefix backend run deploy:seed`. El seed
incluye identidades de prueba con acceso conocido; consulta `backend/prisma/seed.ts`.
No lo ejecutes para reparar producción ni para recuperar una cuenta ADMIN. Aunque
los usuarios existentes no cambien su contraseña al hacer upsert, puede modificar
roles, relaciones y otros datos demo. En el VPS deja `RUN_SEED=false` y
`ALLOW_PROD_SEED=false`.

## 6. Trabajar en el backend

Una petición pasa por controlador, DTO/validación, autenticación/permisos, servicio
y Prisma. El **controlador** define la ruta; el **DTO** limita los datos admitidos;
el **servicio** aplica la regla; **Prisma** consulta y modifica la base. Los
guards comprueban rol y pertenencia real a la escuela o familia.

Ejemplo: para cambiar quién puede marcar asistencia, revisa `attendance/` y
`authorization/`, no solo el botón React. Para un cobro, revisa `fee-payments/`
y sus pruebas: una confirmación repetida no debe duplicar un pago. Para devolver
un nuevo campo a la web, cambia su contrato y la vista que lo consume.

Trabaja en el módulo del dominio. Conserva DTO, controlador, servicio y pruebas
separados; usa transacciones cuando una operación deba confirmar varios cambios
juntos. Usa el bloqueo/concurrencia ya existente en cupos, inscripciones y pagos.
No concedas acceso por recibir un `dojoId` del navegador ni registres cuerpos con
contraseñas, tokens, documentos o información personal.

Comprobación corta durante una modificación, LOCAL:

```bash
npm --prefix backend run typecheck
npm --prefix backend run test -- --runInBand privacy.service.spec.ts
npm --prefix backend run lint:ci
```

El nombre de la prueba es un ejemplo; reemplázalo por el dominio que cambiaste.
`strict: true` detecta incompatibilidades de tipos, pero no reemplaza validaciones
ni permisos. Antes de publicar, ejecuta también los controles de la sección 9.

`npm run build` dentro de `backend` genera `dist/src/main.js`. Docker usa ese
archivo; no necesita `start:dev` en producción. Su entrypoint aplica las
migraciones pendientes, sincroniza el catálogo y después inicia NestJS. Si falla
una migración, la API puede no llegar a escuchar: revisa la sección 20.

## 7. Trabajar en el frontend y el modo offline

`frontend/src/pages/` contiene rutas; `components/`, piezas de interfaz;
`services/`, comunicación HTTP; `platform/`, persistencia y adaptación nativa;
`guards/`, restricciones de navegación. Los guards visuales ayudan al usuario,
pero la API vuelve a comprobar permisos.

Para un cambio de interfaz, encuentra su página, sigue la llamada al servicio y
comprueba que el contrato coincide con la API. Evita duplicar reglas financieras
o permisos en componentes. Verifica estados de carga, error, vacío y reintento.

LOCAL:

```bash
npm --prefix frontend run dev
npm --prefix frontend run test -- src/platform/nativePush.test.ts
npm --prefix frontend run lint:ci
npm --prefix frontend run build
```

`build` revisa TypeScript y genera `frontend/dist/`. Cambiar una variable Vite
requiere volver a compilar; reiniciar Nginx por sí solo no reconstruye JavaScript.
En producción las URLs correctas son `https://dojirapp.cl/api`.

La fuente del service worker es `frontend/scripts/service-worker.js`.
`frontend/scripts/sync-mobile-release.mjs` genera `public/sw.js`, el manifiesto
móvil y versiones nativas. Modifica la fuente, no solamente el archivo generado.

Las colas y borradores offline pertenecen a una **cuenta y escuela concretas**.
Prueba recarga, cierre/reapertura y reconexión. Comprueba que los datos llegan a
la base una sola vez y que no aparecen después de cambiar de usuario. No añadas
API privada o documentos privados a la caché pública del shell.

Si un usuario ve una versión antigua, primero comprueba conexión, recarga normal
y actualización del service worker. **No borres datos del sitio ni reinstales la
app si hay borradores sin sincronizar**: podrías perderlos. Pide sincronizar y
verificar los datos antes de limpiar almacenamiento.

## 8. Modificar la base de datos

Una **migración** es un archivo SQL versionado que transforma el esquema. Un
**respaldo** conserva datos. Una migración aplicada no es un respaldo ni se
deshace por volver a un commit anterior.

LOCAL, sobre una base de desarrollo:

```bash
cd backend
npx prisma migrate status
# Edita prisma/schema.prisma antes del siguiente paso.
npx prisma migrate dev --name descripcion_del_cambio
npx prisma generate
cd ..
```

Lee el SQL creado en `backend/prisma/migrations/`. Confirma que no borra columnas
o tablas inadvertidamente, que trata filas existentes y que sus índices y
restricciones son correctos. Versiona tanto `schema.prisma` como la migración.
Si Prisma propone resetear tu base local, verifica primero que realmente sea
una base desechable; no aceptes por costumbre.

En producción se usa **`prisma migrate deploy`**, automáticamente al iniciar la
API. Nunca uses `migrate dev`, `migrate reset` o `db push` para arreglar ese entorno.
No edites una migración que ya fue aplicada. Prefiere cambios aditivos y una
transición en varias entregas: agregar, migrar datos y retirar lo antiguo después.

Antes de una migración delicada, confirma un respaldo reciente y un ensayo de
restauración válido. Prueba contra datos representativos en un entorno aislado.
Si la migración falla parcialmente, inspecciona SQL y estado; no marques una
migración como aplicada solamente para que el servicio arranque. Prisma 6 explica
las opciones en [su guía de migraciones](https://www.prisma.io/docs/orm/v6/prisma-migrate/workflows/development-and-production)
y [reparación de migraciones](https://www.prisma.io/docs/orm/v6/prisma-migrate/workflows/patching-and-hotfixing).

## 9. Comprobar cambios antes de publicarlos

LOCAL, raíz del repositorio:

```bash
npm run check
npm run security
npm --prefix frontend exec -- playwright install chromium
npm --prefix frontend run test:e2e
npm run test:browser:real
git diff --check
```

`check` reúne tipos API, lint sin advertencias, cobertura API/web, compilación de
ambos proyectos y pruebas de mantenedor, SSO, instalador y monitor. `security`
verifica que el detector reconoce un secreto sintético, escanea las fuentes y
audita npm. Necesita Docker y acceso a sus imágenes. Nunca uses `npm audit fix
--force` para pasar un control sin revisar qué versiones instala.

`test:e2e` comprueba contratos visuales con API simulada. `test:browser:real`
levanta su PostgreSQL desechable y API real; comprueba persistencia, permisos,
inscripción, documentos, familias y recorridos offline del navegador. Simula
correo y pagos: no confirma que un proveedor externo cobre o entregue mensajes.
Los puertos 3309 y 4174 deben estar libres. Ejecuta ambas suites de navegador en
serie; no reutilices usuarios o bases operacionales.

Como referencia histórica, el PR #22 aprobó 627 pruebas API y 311 web, con
39,64% y 33,21% de líneas en sus informes completos. **Esos números cambian**.
Los mínimos vigentes están en `backend/package.json` y
`frontend/vitest.config.ts`; Jest calcula su grupo global excluyendo los grupos
con mínimos propios. Pasar los mínimos no significa que todo esté probado.

Si falla un control, lee el primer error concreto. Corrige la causa y repite
la prueba afectada, después los controles del área. No desactives reglas, no
reduzcas umbrales ni excluyas archivos solo para volver verde el resultado.

## 10. Git, PR y fusión

Git conserva versiones. Un **commit** guarda un cambio; una **rama** lo aísla;
un **PR** permite comparar y revisar antes de incorporarlo a `main`. Subir una
rama no despliega la aplicación; fusionar en `main` sí inicia el flujo de entrega.

LOCAL, empieza con una copia limpia:

```bash
git status
git switch main
git pull --ff-only
git switch -c codex/descripcion-del-cambio
```

Si `git status` muestra cambios que quieres conservar, guárdalos antes de cambiar
de rama. No uses `reset --hard` o `clean -fd` para despejar errores sin saber qué
eliminarían. Al terminar tu cambio y las pruebas:

```bash
git diff
git add RUTAS_REVISADAS
git diff --cached
git commit -m "Describe el problema y el cambio"
git push -u origin HEAD
gh pr create --base main --title "Título claro" --body-file /ruta/a/descripcion.md
```

Sustituye `RUTAS_REVISADAS` por archivos concretos y prepara la descripción con
problema, resultado y pruebas. Revisa que no entren `.env`, claves, respaldos,
documentos ni capturas con datos personales. Si Git pide identidad, configúrala
para ese repositorio con `git config user.name` y `git config user.email`.

En GitHub abre el PR y revisa archivos, comentarios y los cuatro controles:
`Test API`, `Test web`, `Security checks` y
`Browser with real API and PostgreSQL`. Deben estar aprobados. No confundas un
trabajo Android omitido con una APK probada. Resuelve conflictos y observaciones
antes de fusionar. La protección de ramas puede estar limitada por el plan del
repositorio; una fusión permitida por GitHub no garantiza que sea correcta.

CLI equivalente para comprobar y fusionar **el PR que tú revisaste**:

```bash
gh pr view NUMERO_PR
gh pr checks NUMERO_PR --watch
gh pr diff NUMERO_PR
gh pr merge NUMERO_PR --squash
git switch main
git pull --ff-only
```

En la web usa Merge → Squash and merge. Revisa que nadie haya cambiado la rama
después de tu revisión. Para fijar un commit concreto, la CLI admite
`--match-head-commit SHA_COMPLETO`. No uses fusiones forzadas ni omitas pruebas
para apurar una entrega.

## 11. Despliegue automático y verificación

Abre [Actions de Dojirapp](https://github.com/Raysus/dojapp/actions) y selecciona
**Test and deploy** para el commit fusionado. Primero corren las pruebas; después
`Deploy Dojirapp` sincroniza y construye en el VPS. Un PR aprobado no sustituye
el resultado de esa ejecución posterior a la fusión.

El flujo habitual:

1. GitHub obtiene el código y usa Node 24.
2. Comprueba tipos, lint, cobertura, seguridad y operaciones aisladas.
3. Autentica SSH con `DEPLOY_SSH_KEY` y el host conocido en `deploy/known_hosts`.
4. Envía backend/frontend a un directorio temporal independiente del VPS.
5. Verifica huellas de contenido y espera un bloqueo `flock` compartido.
6. Conserva `.env`, detecta qué servicio cambió y construye sus imágenes.
7. Levanta contenedores; la API migra la base y sincroniza el catálogo.
8. Espera disponibilidad de web/API y verifica `RELEASE` de la API.
9. Solo entonces escribe las marcas de éxito del despliegue.

Las entregas a `main` se serializan. **No lances un despliegue manual mientras
otro esté activo**. Un `restart` puede ocurrir antes de que NestJS termine de
arrancar: un 502 breve durante esa ventana no es una confirmación de fallo
permanente. Espera el resultado de disponibilidad; un error sostenido sí requiere
investigación. No hay garantía de cero interrupciones ni rollback automático.

Para observar desde LOCAL:

```bash
gh run list --branch main --event push --limit 5
gh run watch ID_EJECUCION --exit-status
```

Confirma que esa ejecución corresponde al commit esperado. Debe terminar
`success`, incluido `Deploy Dojirapp`, no solamente los trabajos de pruebas.
Después ejecuta los `curl` de la sección 1 y consulta `RELEASE` dentro del VPS.
Comprueba con una cuenta de prueba autorizada el recorrido afectado por el cambio.
No hagas un cobro real ni envíes notificaciones masivas para probar una entrega.

Si falla CI, abre el paso rojo o usa `gh run view ID_EJECUCION --log-failed`.
Corrige el código en otro PR si ese es el problema. Para una incidencia transitoria
ya entendida puedes usar `gh run rerun ID_EJECUCION --failed`. **Reejecutar conserva
el commit de aquella ejecución**: no relances una versión vieja cuando `main`
ya tiene una nueva entrega. [Referencia de GitHub](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs).

GitHub puede agotar su cuota de artefactos. Los informes opcionales de cobertura
pueden generar un aviso sin impedir pruebas ni despliegue. Los artefactos Android
son obligatorios cuando solicitas esa compilación: una cuota llena puede bloquear
la entrega móvil. Revisa qué paso falló; no declares que una APK nueva se publicó
si no existe un artefacto nuevo.

## 12. Despliegue manual de emergencia

Úsalo cuando el flujo GitHub no esté disponible y hayas aprobado localmente los
controles necesarios. No evita las migraciones, no recupera datos ni reemplaza
una revisión. El script publica backend y frontend del **directorio actual**,
incluidos cambios no confirmados si los hubiera; por eso exige una copia limpia.

LOCAL, para probar tu acceso SSH sin cambiar el servidor:

```bash
ssh -i /ruta/a/TU_CLAVE -o IdentitiesOnly=yes \
  -o StrictHostKeyChecking=yes \
  -o UserKnownHostsFile=deploy/known_hosts root@192.141.169.43
```

Verifica la identidad del host con la consola del proveedor si la clave cambió.
No desactives `StrictHostKeyChecking` ni aceptes una huella desconocida por inercia.
La configuración actual usa root por llave; `sudo` y usuarios distintos requieren
adaptar permisos y la cuenta del script, no compartir claves.

Antes de publicar, LOCAL:

```bash
git switch main
git pull --ff-only
git status --short
git rev-parse --short HEAD
gh run list --branch main --limit 5
npm run check
npm run security
```

Si hay cambios sin confirmar o una publicación activa, detente y resuelve eso.
En este equipo, el script reconoce automáticamente `~/.ssh/oracle_santiago`.
En otro equipo puedes cargar tu llave en un agente:

```bash
eval "$(ssh-agent -s)"
ssh-add /ruta/a/TU_CLAVE
./scripts/deploy-dojirapp.sh
```

Se espera `OK: COMMIT` al final. Verifica salud pública y `RELEASE`. Para un host
nuevo el script permite `DEPLOY_HOST`, `DEPLOY_USER` y `DEPLOY_KNOWN_HOSTS_FILE`;
no cambies esas variables para publicar en una máquina que no hayas preparado.

Las rutas e imágenes se describen en los scripts; no copies fuentes a mano en
`/opt/dozai/dojirapp` mientras el bloqueo del despliegue está ocupado. Si falla
la construcción, lee su error. Si falla disponibilidad, sigue la sección 20.
La marca de éxito antigua no confirma que todo se haya revertido automáticamente.

## 13. Configurar servicios y credenciales

En LOCAL hay `.env` independientes en backend/frontend. En el VPS manda
`/opt/dozai/.env`, que Compose inyecta a los servicios. Los archivos de ejemplo
son plantillas, **no configuraciones completas de producción**.

Variables principales del servidor:

- `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`: base. La URL de la API se
  forma dentro de Compose con el host Docker `postgres:5432`.
- `JWT_SECRET`: firma de acceso. Rotarlo invalida tokens existentes.
- `MFA_ENCRYPTION_KEY`: clave base64 de 32 bytes para secretos MFA. Conservarla
  junto a la base es esencial; no se rota como un JWT sin plan de recuperación.
- `REDIS_PASSWORD`: debe coincidir entre Redis y consumidores. Cambiar una variable
  no cambia automáticamente todas las sesiones o servicios ya arrancados.
- `DOJIRAPP_API_PUBLIC_URL`, `DOJIRAPP_CORS_ORIGIN`: URL HTTPS y orígenes permitidos.
- `HEALTH_PROBE_TOKEN`: protege `/health/db`; un 403 sin token es esperado.
- `RESEND_API_KEY`, `MAIL_FROM`, `APP_PUBLIC_URL`: correo y enlaces de invitación,
  verificación y contraseña. Email Routing de Cloudflare es recepción, no reemplaza
  el envío transaccional de Resend.
- `FIREBASE_SERVICE_ACCOUNT_JSON`: credencial de servidor FCM. La configuración
  Android `google-services.json` es otro archivo; ambos tienen funciones distintas.
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`: push web.
- `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`: suscripciones de plataforma;
  `MP_CLIENT_ID`, `MP_CLIENT_SECRET`: conexión OAuth de escuelas;
  `MP_MARKETPLACE_FEE_PERCENT`: comisión configurada.
- `RUN_SEED=false`, `ALLOW_PROD_SEED=false`: no activar el seed demo en producción.

Los valores se editan con un editor privado y permisos restringidos. No uses
`cat .env`, `docker inspect` completo ni `docker compose config` sin filtros para
compartir diagnóstico: pueden mostrar credenciales. No subas ese archivo a Git.

Tras cambiar variables de un servicio en el VPS, **recréalo**. `restart` conserva
el entorno del contenedor existente. Para cambios solo de API:

```bash
cd /opt/dozai
docker compose up -d --no-deps --force-recreate dojirapp-api
```

Primero confirma que PostgreSQL y Redis estén sanos. Si modificaste valores
consumidos por otros servicios, actualiza esos servicios de forma coordinada.
Para variables Vite o argumentos de build, reconstruye también la imagen web
mediante el flujo de despliegue; recrear sin construir mantiene el cliente viejo.

Mercado Pago debe conservar el webhook
`https://dojirapp.cl/api/billing/mercadopago/notifications` y el retorno OAuth
`https://dojirapp.cl/api/payments/mercadopago/oauth`, según la configuración de la
aplicación. Consulta [comisiones](PAYMENT_COMMISSIONS.md) y las reglas de cobro
antes de cambiarlos. Las pruebas locales no certifican pagos reales.

**Tuu permanece pausado**: las pruebas sandbox documentadas devolvieron HTTP 403.
No lo habilites cambiando solo una fila o escondiendo un aviso. Requiere validar
creación, firma, retorno, callback repetido y conciliación antes de retirar el
bloqueo. El procedimiento está en [TUU_PAYMENTS.md](TUU_PAYMENTS.md).

## 14. Mantenedor, SSO y sitios externos

El panel es `https://mantenedor.dojirapp.cl`. Usa una cuenta **ADMIN real** de
Dojirapp, con MFA cuando corresponda. No hay una contraseña universal de este
manual. Las sesiones del gateway vencen y reiniciarlo las cierra; eso no borra
usuarios ni el historial persistente.

El gateway consulta el rol vigente y guarda auditoría SQLite en el volumen
`mantenedor_audit`, bajo `/data/audit/`. Su historia registra operaciones hechas
por esa vía; no reconstruye cambios manuales previos o ediciones en los CMS
externos. Si una escritura quedó sin confirmar, consulta primero el recurso
antes de repetirla: puede haberse ejecutado aunque no regresara su respuesta.

La telemetría del VPS se genera cada cinco minutos en
`/opt/dozai/operations-status/status.json`. El gateway la monta en solo lectura.
Datos de más de quince minutos son antiguos. Esto no sustituye el monitor externo:
si el VPS completo cae, su propio panel no puede avisar desde fuera.

**El despliegue habitual solo sincroniza backend y frontend.** Cambios de Caddy,
Compose, gateway, estáticos del mantenedor, cron y adaptadores SSO necesitan una
entrega de infraestructura aparte. Subirlos a Git no los activa.

Para una actualización de infraestructura, prepara copia privada de los archivos
activos, compara el diff con `deploy/`, conserva `.env`, certificados y montajes,
y sincroniza únicamente lo que revisaste. No reemplaces a ciegas el conjunto
Compose: incluye OIKKA e Isshin. Una vez instaladas fuentes y configuración, VPS:

```bash
cd /opt/dozai
docker compose build mantenedor-gateway
docker compose up -d --no-deps mantenedor-gateway
docker compose exec -T caddy caddy validate --config /etc/caddy/Caddyfile
docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile
```

Si cambiaste montajes o variables del propio Caddy, `reload` no basta: debes
recrear ese contenedor después de validar su configuración. Cambiar certificados
también exige validar su dominio, fecha y correspondencia con la llave privada.

SSO comparte `/opt/dozai/secrets/mantenedor-sso` entre gateway, OIKKA e Isshin.
Conserva ese archivo. El adaptador debe instalarse en los repositorios de ambos
sitios y sus imágenes deben reconstruirse antes de retirar acceso anterior.
La instalación y sus condiciones están en [deploy/sso/README.md](../deploy/sso/README.md).

Prueba formulario público, rechazo de recursos sin sesión, ingreso ADMIN, entrada
a ambos sitios, cierre compartido y revocación de rol. `/internal/*` debe seguir
inaccesible públicamente. Reiniciar un servicio no puede suplir un secreto que
falta ni un adaptador no instalado. No crees un ADMIN demo para salir del paso;
recupera tu cuenta con el flujo de contraseña y códigos MFA conservados.

## 15. Android, iOS y pruebas en teléfono

La app actual usa Capacitor, identificador `com.dojapp.app`, versión `1.0.1`, código
`2` al redactar esta guía. El shell de lanzamiento puede cargar
`https://dojirapp.cl`: un despliegue web actualiza esa interfaz sin regenerar la
APK. Cambios en plugins, permisos, configuración Firebase o código nativo **sí
requieren compilar e instalar un paquete nuevo**.

La fuente de versión es `frontend/mobile-version.json`. Al compilar se sincronizan
`public/mobile-release.json`, service worker, Android e iOS. Incrementa
`versionCode` para una nueva entrega móvil y revisa los archivos modificados.

### Compilar Android con GitHub

En Actions → Test and deploy → Run workflow, selecciona `main` y activa
`build_android`. La alternativa CLI, LOCAL, es:

```bash
gh workflow run deploy.yml --ref main -f build_android=true
gh run list --workflow deploy.yml --branch main --limit 5
```

Identifica la nueva ejecución y espera su resultado con `gh run watch`.
Ese workflow también puede desplegar la aplicación. Necesita cuota para subir y
descargar `dojirapp-android`; no sirve un informe opcional omitido como sustituto.

**Comportamiento corregido del workflow:** requiere los cuatro secretos de firma,
compila APK y AAB **release** y verifica el APK con `apksigner`; rechaza el
certificado Android Debug y la depuración habilitada. Solo publica la APK release
como `dojirapp.apk`, sin fallback a debug. Si faltan credenciales, el trabajo móvil
solicitado falla y bloquea ese despliegue. Las publicaciones que omiten Android
conservan el archivo anterior, que puede seguir siendo una edición de pruebas.

Consulta la [guía de distribución móvil](MOBILE_DISTRIBUTION.md) para el diagnóstico
de la APK 1.0.1, los avisos de Play Protect/Samsung, la alternativa web y la
migración de firma antes de reemplazar una instalación. La firma release no
garantiza que desaparezca todo aviso ni la aprobación de las tiendas.

Un despliegue normal conserva la APK existente si no recibe una nueva. La URL
del manifiesto puede cambiar su consulta de versión web sin cambiar la versión
del binario. Comprueba `https://dojirapp.cl/mobile-release.json` y el artefacto
real, no solamente el nombre de descarga.

### Compilar y probar localmente

Con Java 21, SDK 36, build-tools 36.0.0 y platform-tools preparados, LOCAL:

```bash
cd frontend
npm ci
npm run build
CAP_SERVER_URL=https://dojirapp.cl npx cap sync android
cd android
./gradlew assembleDebug
cd ../..
adb devices -l
```

La salida está en `frontend/android/app/build/outputs/apk/debug/app-debug.apk`.
Para instalarla en **tu teléfono de prueba autorizado**:

```bash
adb install -r frontend/android/app/build/outputs/apk/debug/app-debug.apk
```

Un error de firma al actualizar no se arregla desinstalando sin pensar: puedes
perder datos locales pendientes. Conserva el paquete/firma correcto o sincroniza
primero y acuerda una reinstalación. No distribuyas el paquete debug como si fuera
una versión de tienda verificada.

Para probar una API LAN, configura `VITE_API_URL_ANDROID` con la IP del equipo,
conecta ambos a la misma WiFi y no uses `localhost` como IP del equipo desde el
teléfono. Un bundle de producción da prioridad a `VITE_API_URL_PRODUCTION`, y un
shell remoto carga la web remota: cambiar solo la variable Android puede no
cambiar el destino efectivo. Revisa `src/platform/env.ts` y genera el tipo de
build apropiado. HTTP/mixed content se limita al ensayo LAN, no al lanzamiento.

Si `adb devices -l` muestra `unauthorized`, desbloquea y acepta depuración USB.
Si no aparece el teléfono, comprueba cable de datos, USB, permisos udev y
platform-tools. No atribuyas ese problema a React o a la API. Revoca la depuración
USB cuando termines si no la necesitas.

Recorrido manual con datos ficticios y permiso del dueño del dispositivo:

1. Login y escritura con teclado: correo/contraseña visibles y pantalla sin desborde.
2. Volver del fondo; cerrar proceso y reabrir: sesión y ruta coherentes.
3. Dejar borrador, cortar red, cerrar y abrir en frío; reconectar y comprobar una
   sola sincronización. El shell remoto tiene límites: valida este caso físicamente.
4. Conceder notificaciones, confirmar registro FCM, enviar un aviso solo al equipo
   de ensayo y comprobar recepción y ruta al tocarlo.
5. Cambiar usuario/escuela y verificar aislamiento. Limpiar datos ficticios y
   restaurar ajustes temporales del dispositivo.

En el Samsung se comprobaron teclado, fondo/reapertura y FCM; siguen pendientes
reapertura offline nativa, todos los avisos de negocio e iPhone. El modo Pixel de
Chromium no equivale a una prueba Android nativa. iOS requiere macOS, Xcode,
firma Apple y `npm --prefix frontend run sync:ios`; no se compila en este Linux.

## 16. Respaldos y ensayo de restauración

La programación verificada en el VPS, zona `America/Santiago`, es:

- **Diario 03:30:** `/usr/local/sbin/dojirapp-db-backup.sh`.
- **Cada hora, minuto 23:** reenvío de copias SQL pendientes.
- **Día 1 de cada mes 04:30:** `/usr/local/sbin/dojirapp-restore-test.sh`.
- **Día 2 de cada mes 05:15:** copia completa y ensayo de esa misma copia.
- **Cada cinco minutos:** telemetría mediante `mantenedor-status.py`.

El respaldo hace `pg_dump`, comprime SQL, cifra con GPG/AES-256, guarda en
`/root/backups/` y sube al worker externo. Conserva copias locales 60 días y
externas 90 días. El domingo envía una copia cifrada por correo. Si falla ese
envío, se registra como `MAIL` por separado del resultado del respaldo. Las horas
se rigen por la zona del servidor.

Si falla la conexión al Worker por su ruta habitual, el cliente usa otra entrada
de Cloudflare resuelta por DNS y sigue validando TLS para el nombre original del
Worker. La alternativa se aplica solo al destino predeterminado.

El worker de respaldos admite archivos de hasta **25 MiB**. El crecimiento de
documentos puede alcanzar ese límite. El rechazo HTTP 413 exige revisar capacidad
y almacenamiento externo, no reducir el respaldo hasta omitir tablas.
La repetición reutiliza el archivo cifrado del día. Si el almacén ya tiene ese
nombre, el script descarga y coteja el contenido antes de confirmar el éxito.
El reenvío procesa hasta diez copias faltantes por hora, empezando por la más
reciente. El monitor usa la fecha del archivo y exige la copia del día a partir
de las 10:00 de Chile, al terminar el margen para la captura de las 03:30.

VPS, lectura de evidencia:

```bash
ls -lh /root/backups/dojirapp-*.sql.gz.gpg
journalctl -t dojirapp-db-backup -n 20 --no-pager
journalctl -t dojirapp-restore-test -n 20 --no-pager
timedatectl
```

Los registros deben mostrar éxito reciente, incluida subida. Revisa información
sensible antes de compartir logs. Un checksum prueba integridad de un archivo,
**no prueba que la base pueda restaurarse**.

El ensayo mensual descarga la copia externa más reciente, la descifra y la carga
en PostgreSQL desechable sin red; comprueba tablas y elimina sus recursos. No
escribe en la base productiva. Puedes ejecutarlo manualmente, VPS, sin correo:

```bash
RESTORE_TEST_NO_MAIL=1 /usr/local/sbin/dojirapp-restore-test.sh
```

Se espera `OK: ... restaurado en contenedor aislado`. Es un ensayo con lectura
de datos reales: los temporales están protegidos y el script los elimina.
Los últimos 15 resultados por operación se conservan en
`/var/lib/dojirapp-backup/` y se incluyen en la telemetría del mantenedor.
Para una copia manual sin correo, usa `BACKUP_NO_MAIL=1
/usr/local/sbin/dojirapp-db-backup.sh` y recuerda la regla de no sobrescritura
externa.

La frecuencia diaria implica una pérdida posible de cambios desde el último
respaldo sano, potencialmente cercana a 24 horas y mayor si las copias fallaron.
La alerta de copia atrasada usa 30 horas. No hay tiempo de recuperación garantizado:
ensáyalo y mide cuánto tarda en tu infraestructura.

### Lo que necesita otra copia

El SQL incluye los documentos guardados como bytes en PostgreSQL, pero no
configuración del servidor, SQLite del gateway ni archivos de OIKKA/Isshin.
Programa y comprueba copias cifradas separadas de esos elementos.

Ejemplo de archivo de configuración privado, **VPS**, ejecutado deliberadamente
por root con frase GPG ya conservada fuera del servidor:

```bash
set -o pipefail
umask 077
tar -C /opt/dozai -czf - .env docker-compose.yml Caddyfile secrets caddy-certs \
  | gpg --batch --symmetric --cipher-algo AES256 \
    --passphrase-file /root/.db-backup-passphrase \
    --output "/root/backups/config-dojirapp-$(date +%Y%m%d-%H%M%S).tar.gz.gpg"
```

Este ejemplo no se sube automáticamente al worker de SQL, cuyo formato de nombre
es distinto. Transfiérelo a tu almacenamiento seguro y ensaya abrirlo. No lo
versiones. Para volúmenes con SQLite o sesiones, prepara una copia consistente:
detén el escritor correspondiente o usa un método de backup soportado. No copies
solo `admin-audit.sqlite` en uso ignorando su WAL. La auditoría y los datos de los
otros sitios deben tener su propio procedimiento de restauración comprobado.

## 17. Recuperar una base sin sobrescribir la actual

Esta sección es para una pérdida de datos confirmada. Identifica la hora objetivo,
la copia apropiada y el código compatible; registra qué cambios posteriores se
perderían. Si el VPS aún funciona, conserva primero su estado actual. Si hay
sospecha de intrusión, preserva evidencia antes de reinstalar o limpiar.

### A. Obtener y descifrar la copia

Puedes usar una copia local cifrada, el adjunto semanal o descargar una del almacén
externo. Para listar y descargar desde el VPS usa el helper existente, que evita
poner el token en argumentos visibles. Ejecútalo en una sesión Bash privada:

```bash
umask 077
. /usr/local/lib/dojirapp-backup-common.sh
mkdir -p /root/recuperacion-dojirapp
offsite -f -o /root/recuperacion-dojirapp/lista.json "$OFFSITE_URL/backups"
python3 -m json.tool /root/recuperacion-dojirapp/lista.json
```

Elige un nombre de la lista por fecha. No imprimas `$TOKEN_FILE`, `$PASS_FILE` o
`$RESEND_API_KEY`. Sustituye `FECHA` por el día real del archivo elegido:

```bash
offsite -f -o /root/recuperacion-dojirapp/respaldo.gpg \
  "$OFFSITE_URL/backups/dojirapp-FECHA.sql.gz.gpg"
gpg --batch --decrypt --passphrase-file /root/.db-backup-passphrase \
  --output /root/recuperacion-dojirapp/respaldo.sql.gz \
  /root/recuperacion-dojirapp/respaldo.gpg
gzip -t /root/recuperacion-dojirapp/respaldo.sql.gz
```

La copia descifrada contiene datos personales; permanece bajo `/root`, con acceso
restringido. El paso `gzip -t` debe terminar sin error. Fuera del VPS puedes
usar `gpg --decrypt` con la frase guardada, introducida de forma privada.

### B. Restaurar en otra base y validar

Lo más seguro para ensayar es el contenedor sin red de la sección 16. Para una
recuperación real en el PostgreSQL existente puedes preparar una **base nueva**,
con espacio suficiente, sin escribir en la actual. VPS:

```bash
cd /opt/dozai
docker compose exec -T postgres sh -c \
  'createdb -U "$POSTGRES_USER" -T template0 dojirapp_recuperacion'
set -o pipefail
gzip -dc /root/recuperacion-dojirapp/respaldo.sql.gz \
  | docker compose exec -T postgres sh -c \
    'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d dojirapp_recuperacion' \
    > /root/recuperacion-dojirapp/carga.log 2>&1
```

Si ya existe `dojirapp_recuperacion`, no la borres ni mezcles cargas: revisa quién
la creó y elige un nombre nuevo en todos los comandos. Un error de carga requiere
leer `carga.log` en privado y corregir causa/roles/versión antes de seguir.
El formato es SQL comprimido: se restaura con **psql**, no con `pg_restore`.
[Referencia PostgreSQL 16](https://www.postgresql.org/docs/16/backup-dump.html).

Comprueba que existen las tablas y que corresponden a la fecha objetivo:

```bash
docker compose exec -T postgres sh -c \
  'psql -X -U "$POSTGRES_USER" -d dojirapp_recuperacion -c "SELECT count(*) FROM \"User\";"'
docker compose exec -T postgres sh -c \
  'psql -X -U "$POSTGRES_USER" -d dojirapp_recuperacion -c "SELECT count(*) FROM \"Dojo\";"'
```

También valida asistencia, documentos, matrículas y pagos relevantes con una API
aislada, sin claves de proveedores ni tareas automáticas. Que existan dos tablas
no certifica una restauración de negocio completa. Comprueba que tu rol SQL de
producción sigue existiendo: `pg_dump` de una base no incluye todos los roles
globales del servidor. Conserva también `MFA_ENCRYPTION_KEY` del momento apropiado.

### C. Activar la base recuperada

Solo después de aprobar la copia, elegir una ventana de mantenimiento y aceptar
el efecto de volver a esa fecha:

1. Detén nuevas escrituras: pausa API y gateway con
   `docker compose stop dojirapp-api mantenedor-gateway`. Considera webhooks,
   intentos de pago y clientes con colas offline antes de reabrir.
2. Conserva un respaldo del estado que vas a sustituir y una copia privada del
   `.env`. No elimines la base anterior.
3. En `/opt/dozai/.env`, cambia únicamente `POSTGRES_DB` al nombre validado,
   por ejemplo `dojirapp_recuperacion`. En el Compose actual esto cambia la URL
   de la API y el chequeo del contenedor PostgreSQL. No cambies usuario o clave
   como parte incidental de esta recuperación.
4. Ejecuta `docker compose up -d postgres` y espera estado sano. La base restaurada
   debe estar en su volumen persistente existente. En una instalación nueva,
   prepara primero usuario/roles y permisos adecuados.
5. Con una imagen de API previamente revisada para ese esquema, ejecuta
   `docker compose up -d --no-deps --force-recreate dojirapp-api mantenedor-gateway`.
   El entrypoint aplicará migraciones pendientes: confirma antes cuáles son.
6. Verifica salud, login, permisos, datos de fecha objetivo, documentos y el
   recorrido afectado. Reconcilia los estados con Mercado Pago antes de repetir
   cobros; restaurar la DB no revierte transacciones del proveedor.
7. Reabre operaciones, observa errores y confirma el siguiente respaldo del
   nombre de base nuevo. Conserva temporalmente la anterior de forma restringida.

No hagas este cambio si la infraestructura dejó de coincidir con el Compose
descrito. Cambiar la variable por sí solo no crea ni restaura una base. Volver
después al nombre anterior deja fuera escrituras recibidas en la recuperada:
requiere otra decisión y conciliación, no un vaivén automático.

Cuando termine la retención acordada, elimina de forma controlada los temporales
descifrados. Conserva los cifrados y la evidencia del ensayo. El borrado normal
de un archivo no garantiza borrado físico en todos los discos o snapshots.

## 18. Volver a una versión anterior del código

Primero distingue **fallo del código**, **migración** y **datos perdidos**. Un
rollback de aplicación no deshace migraciones ni acciones externas. Si la nueva
base dejó de ser compatible, prepara una corrección hacia adelante o una
recuperación ensayada; no publiques código antiguo a ciegas.

Para un cambio de aplicación que sí admite vuelta atrás, crea un nuevo commit
de reversión. LOCAL, con copia limpia y controles de la versión resultante:

```bash
git switch main
git pull --ff-only
git switch -c codex/revertir-cambio
git revert COMMIT_A_REVERTIR
```

El ejemplo corresponde a un commit normal o squash. Un merge con varios padres
requiere identificar el padre correcto; no añadas `-m` al azar. Revisa los
conflictos, conserva migraciones ya aplicadas y prepara explícitamente la
compatibilidad del historial y del código. Ejecuta las comprobaciones, sube la
rama, abre un PR y usa el mismo flujo de entrega. No reescribas `main` con push
forzado.

Para preparar una versión antigua sin alterar tu carpeta de trabajo puedes usar
`git worktree add --detach /ruta/nueva COMMIT_SANO`. Esto solo prepara código;
no valida que sea seguro publicarlo contra la base actual. Un despliegue manual
posterior debe seguir la sección 12 y dejar trazabilidad de la versión activada.

## 19. Monitor externo y alertas

`dojirapp-uptime` corre en Cloudflare cada cinco minutos, fuera del VPS. Comprueba
web, API y noticias públicas de OIKKA/Isshin. Reintenta peticiones, exige dos
ciclos fallidos para confirmar caída, envía aviso de recuperación y limita los
recordatorios. Resend debe estar disponible para entregar el correo.

Cada hora revisa que haya un respaldo externo con menos de 30 horas. **Comprueba
metadatos, no descifra ni restaura la copia**. Una alarma de respaldo no significa
necesariamente que la DB esté caída; requiere revisar la programación y la subida.

LOCAL, con cuenta Cloudflare autorizada y Wrangler disponible:

```bash
cd deploy/uptime-worker
npx wrangler whoami
npx wrangler deployments list
npx wrangler kv key get state --binding STATE --remote
cd ../..
```

`lastRunAt` debe ser reciente, idealmente del último ciclo y siempre menos de
quince minutos. Revisa `down` y `fails`. Si el latido es antiguo, examina Cron
Triggers y logs en Cloudflare: el monitor podría estar detenido aunque el VPS
esté sano. Si Cloudflare o Resend fallan, este mismo circuito puede no avisarte.

Para actualizar el monitor, primero `npm run test:monitor`; después, desde su
directorio, `npx wrangler deploy --dry-run` y `npx wrangler deploy --keep-vars`.
Confirma un latido automático posterior y conserva bindings `STATE`/`BACKUPS`,
secreto `RESEND_API_KEY` y destinatarios. No crees caídas ficticias en producción
para probar correos. La guía específica está en
[deploy/uptime-worker/README.md](../deploy/uptime-worker/README.md).

El almacén de respaldos es otro worker: `deploy/backup-worker/`. Tiene binding
`BACKUPS` y secreto `UPLOAD_TOKEN`, igual al archivo de token del VPS. Actualizar
`dojirapp-uptime` no actualiza ese almacén y desplegar la API tampoco despliega
ninguno de los dos. No recrees namespaces KV vacíos al recuperar infraestructura
si aún necesitas las copias existentes.

## 20. Resolver incidentes frecuentes

### No abre el dominio, TLS falla o Cloudflare muestra error

Comprueba DNS y estado del proxy en Cloudflare, dominio y pago del proveedor,
conectividad del VPS, Caddy y certificados. Un certificado Origin CA está pensado
para el tramo Cloudflare-origen: el navegador puede no confiar en él si desactivas
el proxy. No cambies a DNS sin proxy o bajes la seguridad TLS como solución genérica.
La configuración del origen se explica en
[Cloudflare](https://developers.cloudflare.com/ssl/origin-configuration/origin-ca/).

VPS:

```bash
cd /opt/dozai
docker compose ps caddy
docker compose exec -T caddy caddy validate --config /etc/caddy/Caddyfile
openssl x509 -in /opt/dozai/caddy-certs/dojirapp.crt -noout -dates -subject
```

El Caddyfile actual usa certificados de archivo y `auto_https off`: no asumas que
Caddy renueva esos archivos por sí solo. Lleva control de vencimiento de todos
los dominios. El instalador Origin CA del repo afecta Caddy compartido; sigue su
script y valida cobertura de `dojirapp.cl`, `www` y `mantenedor` antes de usarlo.

### Web responde pero API devuelve 502

Durante un arranque espera el chequeo de disponibilidad. Si persiste, VPS:

```bash
cd /opt/dozai
docker compose ps dojirapp-api postgres redis
docker compose logs --tail=100 dojirapp-api
docker compose exec -T dojirapp-api cat RELEASE
```

Examina migraciones, conexión DB/Redis, variables obligatorias y reinicios por
memoria. Los logs se leen en privado. No recrees PostgreSQL o Redis por probar.
Una API sana dentro de Docker con 502 público apunta a proxy/red/rutas; una API
que no inicia exige resolver su primer error de arranque.

### API dice ok, pero las operaciones fallan

`/health` no comprueba la DB. Usa la vista de monitor del mantenedor, que puede
consultar la sonda protegida, y el chequeo interno PostgreSQL:

```bash
cd /opt/dozai
docker compose exec -T postgres sh -c \
  'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
```

Comprueba también una consulta real autorizada desde la aplicación. Un 403 en
`/api/health/db` sin `X-Health-Token` es la protección esperada; no la elimines.
Un 401 puede ser sesión vencida; un 403 de negocio, permiso/escuela; un 409,
conflicto de versión u operación. No asignes rol ADMIN para ocultar esos fallos.

### Falló una migración

VPS, solo para observar:

```bash
cd /opt/dozai
docker compose logs --tail=150 dojirapp-api
docker compose run --rm --no-deps --entrypoint npx dojirapp-api prisma migrate status
```

El segundo comando crea un contenedor temporal con la configuración de API para
consultar estado; no inicia su entrypoint normal. Comprueba espacio, bloqueos,
SQL y restricciones. La resolución debe corresponder a lo que realmente quedó
aplicado. Antes de `migrate resolve` usa la referencia Prisma de la sección 8 y
una copia aislada. No ejecutes `reset`, no borres `_prisma_migrations` ni cambies
checksums para esconder una discrepancia.

### El servidor se queda sin espacio o memoria

VPS:

```bash
df -h
free -h
docker system df
docker stats --no-stream
```

Identifica si crecen imágenes de construcción, logs, respaldos o datos reales.
Revisa el efecto de cualquier limpieza antes de hacerla. **No uses
`docker compose down -v`, `docker volume prune` o `docker system prune --volumes`
en producción**: pueden eliminar los datos que quieres conservar. No suprimas
respaldos para resolver falta de espacio sin otra copia verificada.
[La opción `-v` elimina volúmenes](https://docs.docker.com/reference/cli/docker/compose/down/).

### No llegan correos, push o pagos

Si web y API están sanas, revisa el proveedor concreto, sus credenciales y el
estado de entrega. Correo: Resend, dominio remitente, spam, cuota y URL pública.
Push nativo: permiso Android, Firebase del paquete, credencial FCM y registro del
dispositivo. Push web: VAPID y suscripción. Pagos: webhook, firma, OAuth y cuenta
de la escuela. No compartas tokens ni cuerpos completos de rechazos.

Una respuesta fallida o lenta de checkout no prueba que el cobro no ocurrió.
Consulta al proveedor y concilia el intento existente antes de repetirlo.
Tuu sigue pausado; usarlo requiere resolver su bloqueo documentado.

### No puedo entrar al mantenedor

Prueba acceso normal a Dojirapp, rol ADMIN vigente, contraseña/MFA y cookies.
Un reinicio del gateway obliga a iniciar sesión otra vez. Si falla el SSO,
comprueba gateway sano, montajes del secreto compartido y adaptador de cada sitio.
Si solo está antigua la telemetría, revisa su cron; no restaures la DB por eso.
Usa códigos de recuperación guardados ante pérdida de MFA. Sin cuenta alternativa
o códigos, corresponde recuperación administrativa controlada con verificación
de identidad; el repo no ofrece un botón universal para saltar MFA.

### No puedo entrar por SSH

Comprueba IP, llave, red, permiso de acceso y consola del proveedor. No cambies
`known_hosts` sin verificar la huella. Antes de modificar SSH, mantén tu sesión
actual, valida con `sshd -t`, recarga y abre una segunda conexión. Conserva una
consola de emergencia: un error de firewall puede bloquearte fuera del host.

### Exposición de una credencial o posible intrusión

Revoca/rota la credencial afectada en su proveedor, determina su alcance y preserva
evidencia. Borrarla del último archivo Git no revoca su valor ni limpia el historial.
Evalúa sesiones, claves MFA, DB, respaldos y cuentas administrativas antes de
recuperar. El procedimiento de respuesta está en
[deploy/docs/procedimiento-brecha.md](../deploy/docs/procedimiento-brecha.md).
No incluyas copias de datos personales en tickets o registros de intervención.

## 21. Reconstruir el servicio en otro VPS

Esto es una **recuperación de infraestructura**, no un despliegue ordinario.
El repositorio tiene piezas de configuración, pero no un instalador probado de
todo el VPS desde cero. Hay elementos externos que debes conservar: archivos
activos, DNS, firewall, repositorios de OIKKA/Isshin y secretos. No puedes
recuperar claves perdidas únicamente clonando Git.

Orden de trabajo:

1. Reserva la máquina, activa consola de emergencia, instala Docker/Compose y
   herramientas de respaldo compatibles. Conserva PostgreSQL 16 durante la
   recuperación; una migración mayor del motor es otra tarea.
2. Configura hora `America/Santiago`, acceso SSH por llave y firewall. No cierres
   tu vía de consola y no publiques PostgreSQL/Redis a Internet.
3. Recupera `/opt/dozai/docker-compose.yml`, `Caddyfile`, `.env`, certificados,
   secreto SSO y recursos estáticos desde tu archivo cifrado. Usa el repositorio
   para comparar, no para reemplazar secretos por ejemplos.
4. Prepara el código en `/opt/dozai/dojirapp/backend` y `frontend`, además de
   `/opt/dozai/mantenedor-gateway`, `/opt/dozai/mantenedor`, `/opt/dozai/oikka-chile`
   y `/opt/dozai/isshinryutemuco`. Las URL y versiones de esos dos repositorios
   externos deben estar en tu inventario privado. Conserva sus adaptadores SSO.
5. Recupera volúmenes/archivos de los sitios y auditoría del gateway con su copia
   consistente. Verifica nombres de volúmenes: Compose usa el nombre de proyecto
   para identificarlos. Crear otro proyecto puede crear volúmenes vacíos distintos.
6. Levanta solo PostgreSQL/Redis con la configuración restaurada, recupera roles
   y la DB validada, y confirma lectura de datos. Mantén la API fuera hasta
   comprobar esquema, claves MFA y las migraciones que se aplicarían.
7. Construye y levanta API, web, gateway y sitios según sus dependencias. Revisa
   disponibilidad interna antes de servir tráfico. Valida Caddy y TLS al final.
8. Instala fuentes operativas del repo en `/usr/local/lib/` y `/usr/local/sbin/`
   según las rutas de la sección 16 y `deploy/mantenedor-gateway/README.md`.
   Recupera archivos root-only de frase GPG/token, cron y permisos. No generes
   una frase nueva si necesitas descifrar respaldos antiguos.
9. Valida backups y ensayo aislado. Reactiva Workers existentes; conserva los
   namespaces KV con copias. Actualiza destinos solo cuando cambie el dominio.
10. Cambia DNS al nuevo VPS cuando el servicio esté preparado. Actualiza la
    huella SSH verificada en `deploy/known_hosts`, `DEPLOY_SSH_KEY` si corresponde
    y el host del script de despliegue (su valor predeterminado está en el código).
11. Revisa correo, FCM, Mercado Pago, SSO, cargas privadas, permisos y un recorrido
    por escuela/familia con datos de ensayo. Confirma monitor sano y backup nuevo.
12. Mantén el host anterior restringido durante el período acordado de reversión;
    evita que ambos acepten escrituras o ejecuten respaldos con el mismo nombre
    sin coordinación. Registra cuál es el servidor operativo.

No copies el directorio de datos PostgreSQL en caliente entre versiones como
sustituto de una restauración. No retires el host anterior hasta comprobar la
recuperación funcional y reconciliar pagos o eventos pendientes. Anota la duración
real y corrige esta guía con lo aprendido en un simulacro.

## 22. Rutina de mantenimiento

**Cada día o ante una alerta:** revisa web/API, monitor externo y copia reciente.
Consulta errores relevantes en el mantenedor sin exportar datos sensibles.

**Cada semana:** revisa disco/memoria, avisos del VPS/proveedores, Dependabot,
capacidad del almacén externo y fallos de CI. Mantén pago de dominio, VPS y
proveedores al día. Actualiza dependencias en una rama, revisa sus notas,
instalación limpia y pruebas; no fusiones migraciones mayores automáticamente.

**Cada mes:** revisa el resultado real de restauración, usuarios ADMIN, códigos
de recuperación, acceso a proveedores y copias de configuración/volúmenes.
Confirma que la frase GPG conservada fuera del servidor abre una copia reciente.

**Antes de actualizar el sistema o reiniciar el VPS:** confirma respaldos y acceso
por consola, escoge ventana y revisa qué paquetes cambiarán. Este host usa `dnf`,
no `apt`. No mezcles una actualización mayor de OS/PostgreSQL con una entrega
funcional. Tras reiniciar, verifica Docker, servicios, cron, salud y monitor.

**Antes del vencimiento de certificados o dominios:** prepara renovación y
verificación. `auto_https off` no renueva los archivos por ti. Actualiza también
los contactos y fechas públicas de `security.txt` cuando corresponda.

Pendientes conocidos de la fecha de esta guía:

- Ampliar cobertura global; los mínimos actuales son una protección inicial.
- La migración de esta entrega usa Nest 12, TypeScript 6 en backend y las nuevas
  reglas de lint; mantener Node 24.9 o posterior de la rama 24.
- Ensayar reapertura offline en teléfono y casos de notificación pendientes;
  validar iPhone físicamente y completar distribución móvil definitiva.
- Resolver Tuu en sandbox antes de ofrecerlo a escuelas.
- El respaldo completo y su ensayo aislado de PostgreSQL/SQLite/Redis ya se
  comprobaron. Programar futuras copias según cuota y ensayar aparte el arranque
  de un VPS sustituto y los servicios externos.
- Revisar protección de `main` cuando el plan GitHub permita imponerla.

### Funciones y comprobaciones de la entrega del 26 de octubre

Consulta [la guía de confirmaciones, QR, diagnósticos y borradores](CLASS_OPERATIONS_CONTINUITY.md)
para permisos, plazos y recorridos. La confirmación cierra **30 minutos antes** de
cada clase en horario de Chile. Los registros QR caducan a los dos minutos y el
profesor incorpora la llegada al borrador antes de guardar asistencia.

La evaluación teórica tiene una pantalla `/evaluacion` preparada para reabrirse
sin conexión. Los borradores quedan separados por cuenta, escuela, alumno e
intento. Iniciar, guardar en servidor y entregar requieren conexión. Una entrega
siempre es explícita. Cerrar sesión borra los borradores de teoría del dispositivo;
la caducidad de la sesión los conserva para volver a autenticarse con la misma cuenta.

El [procedimiento de recuperación completa](../deploy/server/FULL_RECOVERY.md)
explica qué contiene la copia cifrada de 90 días y cómo repetir el ensayo aislado.
La prueba del 26 recuperó 1.985 archivos, tres bases SQLite y los almacenes
PostgreSQL/Redis. Las claves deben conservarse fuera del servidor.

El [procedimiento del antivirus](../deploy/malware-scanner/README.md) es un requisito
previo al despliegue de esta API. Si el motor falta o no está sano, el despliegue
se detiene y la versión activa permanece en servicio. Los documentos no pasan
sin análisis en producción. Las firmas se actualizan con Freshclam y el puerto
3310 solo existe dentro de Docker.

## 23. Registro de intervención y referencias

Después de cada intervención anota: fecha/zona, motivo, responsable, commit,
versión de DB, respaldo utilizado, comandos que cambiaron estado, resultado de
pruebas, ejecución GitHub, versión observada en VPS y pendientes. Conserva solo
metadatos; no pegues secretos ni documentos de usuarios.

Ejemplo de registro seguro:

```text
Fecha y zona:
Motivo y servicio afectado:
PR / commit / ejecución GitHub:
Respaldo verificado y hora de sus datos:
Acción realizada:
Salud y versión comprobadas después:
Prueba funcional y resultado:
Impacto o conciliación pendiente:
Responsable y siguiente revisión:
```

Para copiar este manual a otro equipo, guarda también la copia PDF/HTML y los
archivos técnicos citados. Los enlaces externos amplían información; los pasos
críticos y las rutas operativas están escritos aquí para lectura sin Internet.
Las contraseñas y claves deben viajar por tu gestor seguro, no junto a un manual
sin cifrar.

Referencias del repositorio:

- [Inicio y preparación](../README.md), [API](../backend/README.md),
  [frontend](../frontend/README.md) y [calidad](DEVELOPMENT_QUALITY.md).
- [Revisión de dependencias](DEPENDENCY_REVIEW.md),
  [mantenedor](../deploy/mantenedor-gateway/README.md),
  [SSO](../deploy/sso/README.md) y [monitor](../deploy/uptime-worker/README.md).
- [Operación de escuelas](SCHOOL_OPERATIONS.md),
  [familias](DAILY_FAMILY_OPERATIONS.md), [exámenes](EXAM_OPERATIONS.md),
  [torneos](FAMILY_TOURNAMENT_OPERATIONS.md) y [credenciales docentes](INSTRUCTOR_CREDENTIALS.md).

Mantén este documento con cada cambio de hosting, dominio, acceso, backup,
pipeline o proveedor. La referencia más fiable para el comportamiento de una
entrega es su código versionado y la evidencia de que esa versión está ejecutándose.

Las copias PDF/HTML se regeneran desde este Markdown con
`python3 scripts/export-operation-guide.py`, desde la raíz, en un entorno Python
que tenga `markdown-it-py` y `reportlab`. Son herramientas opcionales de
documentación; no forman parte del runtime de la aplicación. El procedimiento
de preparación está en [output/pdf/README.md](../output/pdf/README.md).
