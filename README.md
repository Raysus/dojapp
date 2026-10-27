# Dojirapp

Gestión de escuelas de artes marciales: alumnos y familias, asistencia offline,
contenidos, evaluaciones, mensualidades, pagos y torneos.

La [guía completa de operación](docs/GUIA_OPERACION.md) explica cómo preparar el
equipo, desarrollar, comprobar cambios, fusionar PR, desplegar, mantener respaldos
y recuperar el servicio sin depender del chat. Incluye accesos que debes conservar,
Android/iOS, monitoreo y resolución de incidentes.

Para bloqueos al instalar, consulta la [guía de distribución móvil](docs/MOBILE_DISTRIBUTION.md):
Play Protect, Samsung, firma de producción, migración de la APK de pruebas y opciones para iPhone.

## Desarrollo local

Requisitos: Node.js 24.9 o posterior de la rama 24 LTS (ver `.nvmrc`), npm y Docker Compose. Ejecuta `nvm use` si usas nvm. Instala las dependencias con los
lockfiles existentes; no los regeneres para resolver una instalación fallida.

1. Copia `backend/.env.example` a `backend/.env` y configura `DATABASE_URL` para
   la base local: `postgresql://postgres:postgres@localhost:5434/dojapp`.
   Define también un `JWT_SECRET` local. No compartas ni versiones ese archivo.
2. Copia `frontend/.env.example` a `frontend/.env`; usa
   `VITE_API_URL=http://localhost:3000` para desarrollo.
3. Desde la raíz:

```sh
npm run db:up
npm --prefix backend ci
npm --prefix frontend ci
npm --prefix backend run deploy:migrate
npm --prefix backend run seed:catalog
```

En dos terminales:

```sh
npm run backend:dev
npm run frontend:dev
```

La web usa el puerto 5173 y la API el 3000. El catálogo no crea cuentas de
producción. `deploy:seed` es un seed distinto con datos de demostración; lee
[DEPLOY.md](DEPLOY.md) antes de utilizarlo.

## Estructura

- `backend/`: API NestJS, Prisma y migraciones de PostgreSQL. Los módulos separan
  autenticación, permisos por escuela, asistencia, finanzas y demás operaciones.
- `frontend/`: React/Vite; la misma interfaz se integra con Android/iOS mediante
  Capacitor. Los borradores y colas offline se guardan por cuenta y escuela.
- `packages/domain/`: reglas y tipos compartidos cuando corresponde.
- `deploy/`: infraestructura, operación y mantenedor interno.
- `docs/`: procedimientos funcionales y de desarrollo.

Los controladores validan entradas y permisos; los servicios ejecutan reglas de
negocio y persistencia. Cambios de esquema se agregan como migraciones; no uses
`prisma db push` para sustituir migraciones de entornos compartidos.

## Validación antes de un PR

`npm run check` reúne tipos, lint, cobertura, compilaciones y las pruebas del
mantenedor y del instalador SSO. `npm run test:maintainer` permite ejecutar solo
esas pruebas administrativas.
`npm run test:browser:real` ejecuta el recorrido con PostgreSQL desechable y
`npm run security` reúne el detector de secretos y las auditorías de npm.
Los comandos individuales son:

```sh
npm --prefix backend run typecheck
npm --prefix backend run lint:ci
npm --prefix backend run test:cov -- --runInBand
npm --prefix backend run build
npm --prefix frontend run lint:ci
npm --prefix frontend run test:cov -- --maxWorkers=2
npm --prefix frontend run build
npm --prefix frontend exec -- playwright install chromium
npm --prefix frontend run test:e2e
./scripts/test-browser-real.sh
```

El último comando crea y elimina su propio PostgreSQL y prueba navegador,
API real y persistencia, sin cuentas operacionales. Incluye inscripción y
pagos con correo local y proveedor de pagos simulado; documentos privados,
exámenes y la caché real del service worker en web compilada; no envía mensajes ni
realiza cargos externos. Los puertos 3309 y 4174
quedan reservados durante esa prueba.

Para seguridad:

```sh
python3 scripts/scan-secrets.py --self-test
python3 scripts/scan-secrets.py
npm --prefix backend audit --audit-level=high
npm --prefix frontend audit --audit-level=high
```

Consulta [la guía de calidad](docs/DEVELOPMENT_QUALITY.md) para el alcance de cada
suite, mínimos de cobertura, actualizaciones y la limitación de protección de
rama observada en GitHub. Las pruebas no reemplazan una revisión de código.

El [monitor externo](deploy/uptime-worker/README.md) comprueba los servicios cada
cinco minutos desde Cloudflare y avisa de incidentes y respaldos atrasados.
Su guía explica cómo verificar el latido y el alcance de las alertas.

El acceso administrativo y sus pruebas se describen en
[la guía del gateway](deploy/mantenedor-gateway/README.md) y
[la instalación SSO](deploy/sso/README.md). Su activación en los otros sitios
requiere una entrega coordinada; el despliegue habitual solo publica API y web.


## Confirmaciones, QR y continuidad

La [guía funcional](docs/CLASS_OPERATIONS_CONTINUITY.md) explica confirmaciones
hasta media hora antes de clase, revisión docente de llegadas QR, diagnóstico de
avisos y borradores de teoría sin conexión. El [antivirus privado](deploy/malware-scanner/README.md)
es obligatorio antes de activar la nueva API en producción. El despliegue comprueba
su salud antes de reemplazar la versión activa.

La [copia completa cifrada y su ensayo](deploy/server/FULL_RECOVERY.md) complementan
el respaldo SQL diario. No se incluyen archivos de respaldo ni credenciales en Git.
Para repetir las comprobaciones técnicas: `npm run test:redis`,
`npm run test:malware` y `npm run test:recovery`.
