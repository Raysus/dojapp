# Revisión de dependencias · 24 de octubre de 2026

Se revisaron los nueve PR abiertos de Dependabot y sus fallos de CI. No había
hilos de revisión sin resolver. Los PR que partían del main anterior al #21
seguían mostrando avisos de body-parser, multer y fast-uri ya corregidos en #21;
se valida la continuación sobre main `150cd1c`, que incluye `f0c4a99`,
conservando esas correcciones y los cambios posteriores de credenciales docentes.

## Actualizaciones seleccionadas

- [#13](https://github.com/Raysus/dojapp/pull/13): `actions/setup-node` v7.
  El runtime del proyecto sigue determinado por `.nvmrc` y `engines` (Node 24).
- [#9](https://github.com/Raysus/dojapp/pull/9): `actions/download-artifact` v8.
  Conserva nombre y ruta del artefacto. La descarga sólo corre cuando se construye
  Android; el CI habitual de PR no certifica por sí solo esa rama del workflow.
- [#11](https://github.com/Raysus/dojapp/pull/11): `android-actions/setup-android`
  v4. Su ejecución completa requiere el trabajo Android optativo; esta revisión
  no declara una APK nueva ni cambia el APK publicado.
- [#10](https://github.com/Raysus/dojapp/pull/10): se reemplaza la propuesta
  Nginx 1.29 por la rama estable 1.30, publicada por
  [Nginx](https://nginx.org/en/download.html). Se valida la imagen real.
- [#14](https://github.com/Raysus/dojapp/pull/14): se seleccionan veinte cambios
  de contratos npm de ejecución y pruebas (React/DOM/tipos, plugins Capacitor,
  throttler, validación, fechas, Jest y herramientas de pruebas compatibles).
  Se regeneran lockfiles y se comprueba `npm ci`, tipos, lint, compilación,
  seguridad, cobertura y recorridos reales de navegador/API.

## Cambios separados de esta entrega

- [#8](https://github.com/Raysus/dojapp/pull/8) y
  [#12](https://github.com/Raysus/dojapp/pull/12): Node 25 contradice el contrato
  `>=24 <25`. Aunque sus checks de aplicación estaban verdes, no se adopta un
  runtime diferente sólo en Docker. Dependabot omite Node >=25 hasta una
  migración coordinada de runtime, CI, imágenes y motores de paquetes.
- [#15](https://github.com/Raysus/dojapp/pull/15): actualizar sólo
  `@nestjs/common` a 12 con core/platform/testing 11 no es una migración válida.
  Su instalación falla por dependencias pares.
- [#16](https://github.com/Raysus/dojapp/pull/16): schematics 12 exige TypeScript
  >=6; el proyecto usa TypeScript 5.9. No se usa `--force` ni `--legacy-peer-deps`.
- La parte de lint de #14 falla con 59 errores web y nuevas comprobaciones de
  tipos/formato en API. Requiere adaptar efectos, refs y cálculos de renderizado;
  no se desactivan reglas para incorporar la actualización. Se conservan los
  lockfiles actuales de esos linters y se agrupan sus siguientes propuestas
  aparte. También se agrupan cambios mayores de los paquetes centrales de Nest.

Las actualizaciones seleccionadas se entregan juntas en la rama de continuación;
los PR originales conservan su estado hasta decidir su sustitución o migración.
Un check verde no sustituye validar una rama condicional que no se ejecutó.
