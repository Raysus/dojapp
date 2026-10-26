# Despliegue y operación de Dojirapp

La referencia vigente es la [guía completa de operación](docs/GUIA_OPERACION.md).
Describe el VPS actual, backend, frontend, migraciones, pruebas, GitHub Actions,
publicación manual, Android/iOS, configuración, respaldos y recuperación.

Las antiguas instrucciones de Railway/Neon de este archivo no describen la
infraestructura operativa actual. No uses sus URLs o cuentas de demostración
para configurar producción. El historial Git conserva esa información histórica.

Entradas directas:

- [Preparar el equipo y la copia local](docs/GUIA_OPERACION.md#4-preparar-tu-equipo).
- [Comprobar cambios](docs/GUIA_OPERACION.md#9-comprobar-cambios-antes-de-publicarlos).
- [Git y fusión de PR](docs/GUIA_OPERACION.md#10-git-pr-y-fusión).
- [Despliegue automático](docs/GUIA_OPERACION.md#11-despliegue-automático-y-verificación).
- [Despliegue manual](docs/GUIA_OPERACION.md#12-despliegue-manual-de-emergencia).
- [Respaldos y recuperación](docs/GUIA_OPERACION.md#16-respaldos-y-ensayo-de-restauración).
- [Diagnóstico de incidentes](docs/GUIA_OPERACION.md#20-resolver-incidentes-frecuentes).

El flujo habitual publica backend y frontend al fusionar en `main`; no publica
por sí solo infraestructura, gateway, adaptadores de los otros sitios o Workers.
La entrega termina cuando CI confirma el despliegue y se verifica salud y versión.
No ejecutes un despliegue manual en paralelo a una publicación activa.

El mecanismo se prueba sin servidor ni Docker real con:

```sh
./scripts/test-deploy-dojirapp.sh
```

Los scripts mantienen un bloqueo durante sincronización, construcción y reinicio,
conservan `.env`, verifican disponibilidad y comprueban la versión ejecutada.
Sus fuentes son `scripts/deploy-dojirapp.sh` y
`scripts/deploy-dojirapp-remote.sh`.
