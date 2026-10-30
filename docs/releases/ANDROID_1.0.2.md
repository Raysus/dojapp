# Dojirapp Android 1.0.2

- Paquete: `com.dojapp.app`; código de versión: `3`; mínimo Android 7/API 24.
- Icono y pantalla de inicio: cinturón dorado aprobado.
- APK release sin depuración, firma RSA de producción verificada (APK Signature Scheme v2).
- SHA-256 del APK: `6780550fa0ad8436e4247aa6a8977b668547cc5372bb85308938681df40a956c`.
- Huella SHA-256 del certificado: `015d96bdab2815ef27f60e3219ff3fc3e6bf20645250520735a118217d36ec82`.
- El contenedor carga `https://dojirapp.cl`; esta entrega no publica los cambios web/API pendientes.

## Instalación y migración

La edición 1.0.1 pública usaba una firma debug distinta. Android puede rechazar la
actualización sobre esa instalación. Sincronizar y comprobar los borradores antes
de desinstalar; la sesión y otros datos locales pueden perderse. Conservar las
protecciones del teléfono: una firma de producción no garantiza eliminar avisos
de aplicación desconocida o restricciones de Samsung. No se certificó todavía
una instalación física ni recepción de avisos en un teléfono con esta edición.

El APK y la suma de verificación se conservan como activos de GitHub Releases,
no como archivos binarios en el historial Git. El keystore, sus credenciales y
sus respaldos permanecen privados y no se adjuntan a la entrega. La publicación
del archivo y del manifiesto se serializa con el bloqueo de despliegue del VPS;
se conserva la APK previa para recuperación. GitHub Actions estaba bloqueado
por facturación al preparar esta entrega; no se deshabilitaron sus verificaciones.
