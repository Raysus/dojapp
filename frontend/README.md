# Web y aplicación móvil de Dojirapp

React 19, TypeScript, Vite y Capacitor. Consulta la preparación de la API y la
base de datos en el [README principal](../README.md).

## Desarrollo

```sh
cp .env.example .env
npm ci
npm run dev
```

Configura `VITE_API_URL=http://localhost:3000`. Las variables `VITE_*` terminan en
el cliente: nunca contienen secretos. Para Android se dispone de
`VITE_API_URL_ANDROID`; para producción, `VITE_API_URL_PRODUCTION`.

`npm run build` comprueba TypeScript y genera `dist/`. Los comandos móviles están
en `package.json`; Android requiere además Java/SDK y la configuración propia
del entorno. Los keystores y sus contraseñas no se versionan.

## Organización

- `pages/` y `components/`: rutas y vistas. Los formularios del profesor se separan
  en `components/professor/`; las solicitudes y mutaciones permanecen en el panel.
- `services/`: contratos HTTP y sincronización.
- `platform/`: persistencia offline, borradores, conflictos y adaptación nativa.
- `guards/`: restricciones de navegación; la API vuelve a validar permisos.
- `hooks/useAsyncResource.ts`: carga asociada a una consulta; oculta resultados
  de otra consulta e ignora respuestas que llegan después de cambiar de contexto.

Antes de agregar un estado o efecto, revisa si puede derivarse de los datos o
actualizarse en el evento que lo origina. Los datos y borradores deben permanecer
asociados a la cuenta y escuela correctas.

## Validación

```sh
npm run lint:ci
npm run test:cov -- --maxWorkers=2
npm run build
npx playwright install chromium
npm run test:e2e
```

- Vitest prueba componentes, reglas y persistencia local; exige los mínimos de
  `vitest.config.ts`, incluidos guardias y sincronización offline.
- `test:e2e` usa Chromium y una API simulada para verificar contratos de interfaz.
- Desde la raíz, `scripts/test-browser-real.sh` usa API, JWT y PostgreSQL reales.
  Esa suite verifica persistencia en una sesión nueva, borrador tras recarga,
  sincronización y rechazo de usuarios anónimos, alumnos y profesores ajenos.
  Incluye inscripción, verificación de correo y aprobación de matrícula, además
  del inicio y confirmación de un pago. El buzón de correo es local y el proveedor
  de pagos se simula; no hay mensajes ni cargos externos.

La suite real usa web compilada y service workers habilitados; comprueba caché,
recarga, cierre/reapertura offline y sincronización contra PostgreSQL al volver
la red. No reemplaza una prueba nativa en dispositivos físicos. Capturas y trazas de fallos están en
`test-results/`, `test-results-real/` y los informes de Playwright; todos se ignoran en Git.

Para despliegue, móvil, respaldos y recuperación consulta la
[guía completa de operación](../docs/GUIA_OPERACION.md).
