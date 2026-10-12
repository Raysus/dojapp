# Redis y SSH del servidor

## Redis

- El servicio Redis solo está expuesto dentro de la red privada de Docker; no publica el puerto 6379 en el VPS.
- `REDIS_PASSWORD` vive en `/opt/dozai/.env`, con permisos `600`. No se debe copiar a repositorios ni compartir por chat.
- OIKKA e Isshin guardan ahí las sesiones y los contadores de intentos de acceso. Dojirapp comparte ahí los contadores de limitación de solicitudes.
- Redis usa AOF y el volumen `redis_data`; monitorizar su memoria y respaldar el volumen con el resto de datos del servidor.
- El arranque de las aplicaciones depende del chequeo de salud de Redis. Si Redis no está disponible, no se aceptan sesiones ni se omite el rate limit.

## Intercambio de claves SSH poscuántico

El servidor AlmaLinux usa OpenSSH 9.9. El archivo `/etc/ssh/sshd_config.d/00-pq-kex.conf` antepone `mlkem768x25519-sha256` y `sntrup761x25519-sha512`, manteniendo algoritmos clásicos como compatibilidad.

Antes de aplicar cambios futuros, validar con `sshd -t`; luego recargar con `systemctl reload sshd` y abrir una sesión SSH nueva para confirmar el acceso y el algoritmo negociado. Para revertir, quitar el drop-in, volver a validar y recargar mientras se conserva abierta la sesión actual.
