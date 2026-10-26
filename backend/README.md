# API de Dojirapp

API NestJS 12 con Prisma 6 y PostgreSQL 16. La preparación conjunta de web y API
está en el [README principal](../README.md).

## Ejecutar

Configura `.env` a partir de `.env.example`: `DATABASE_URL` y `JWT_SECRET` son
necesarios. Para la base local del Compose raíz usa el puerto 5434.

```sh
npm ci
npm run deploy:migrate
npm run seed:catalog
npm run start:dev
```

`npm run build` genera `dist/src/main.js`; `npm run start:prod` lo ejecuta.
La configuración de Prisma está en `prisma.config.ts`. Los cambios de esquema
se crean como migraciones versionadas en `prisma/migrations/`.

## Organización y contratos

- `auth/`: JWT, renovación, MFA y tokens de contraseña.
- `authorization/`: roles globales, pertenencia a escuelas y acceso familiar.
- `attendance/`: asistencia, solicitudes y cierre de clases con control de versión.
- `fee-payments/`: cobros; `fee-payment-accounts.ts` se ocupa de conexión OAuth,
  desconexión y avisos; `fee-payment-settings.ts` reúne URLs y política de comisión.
- `prisma/`: cliente de persistencia. Los controladores protegidos reciben
  `AuthenticatedRequest`; el tipo no reemplaza el guard de autenticación.

Para nuevos módulos, mantén DTO, controlador y servicio separados. No registres
contraseñas, tokens ni información sensible en mensajes de error o auditorías.

## Pruebas y controles

```sh
npm run typecheck
npm run lint:ci
npm run test:cov -- --runInBand
npm run build
```

`lint:ci` no permite advertencias; no hay baseline de excepciones. Los dobles de
prueba tipan las partes del contrato que verifican. `test/matchers.ts` conserva
los matchers asimétricos de Jest sin propagar `any`; `test/resolve-action.ts`
permite dobles que devuelven promesas y rechazan errores de manera explícita.

Las pruebas unitarias usan dobles; los scripts `qa-class-operations.ts`,
`qa-continuity-operations.ts` y `test/operations-qa.cjs` verifican operaciones en
bases desechables en CI. Desde la raíz, `scripts/test-browser-real.sh` agrega
navegador real, autenticación y autorización HTTP contra PostgreSQL.

Los mínimos de cobertura están en `package.json`, con controles específicos
para permisos, login, asistencia, inscripciones y pagos. TypeScript usa
`strict: true`; los DTO recibidos por HTTP conservan sus validaciones. El estado global todavía requiere
ampliar pruebas; el mínimo protege contra retrocesos, no certifica ausencia de
fallos. Los resultados quedan en `coverage/`, ignorado por Git.


Nest 12 requiere el conjunto coordinado de paquetes Nest y TypeScript 6. Usa
Node 24.9 o posterior de la rama 24. Los scripts Jest habilitan los módulos VM
para cargar las dependencias ESM. No instales la actualización aislada con
`--force` ni `--legacy-peer-deps`. El adaptador Redis atómico se comprueba con
`../scripts/test-redis-throttle.sh`.

Las confirmaciones, llegada QR, diagnósticos y borradores se describen en
[su guía funcional](../docs/CLASS_OPERATIONS_CONTINUITY.md). En producción,
los documentos requieren el [antivirus privado](../deploy/malware-scanner/README.md).
