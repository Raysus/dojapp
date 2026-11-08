# Copia completa y ensayo aislado de recuperación

La herramienta `dojirapp-full-backup.py` complementa el respaldo SQL diario.
No sustituye la custodia fuera del VPS de la frase GPG ni del acceso a Cloudflare.

## Contenido y destino

La copia incluye PostgreSQL; snapshots consistentes de SQLite del mantenedor;
snapshot RDB de Redis; volúmenes de datos y archivos de OIKKA e Isshin; fuentes de
las aplicaciones sin dependencias ni caches; configuración de Compose/Caddy,
certificados y secretos del servidor, incluidos `.env` y el secreto SSO.
El material descifrado contiene datos personales y credenciales: los temporales
se mantienen bajo `/root`, con permisos privados, y se eliminan al terminar.

El archivo se cifra con GPG/AES-256 usando la frase ya custodiada por el operador.
Solo se sube ciphertext al worker existente de la cuenta Cloudflare:
`https://dojirapp-backups.dojirapp.workers.dev/archives/`.
Se divide en partes de 20 MiB, cada una con checksum. El manifiesto se publica
al terminar todas las partes; la retención externa es de 90 días. El prefijo
`archive-dojirapp-` no se confunde con los respaldos SQL de `/backups/` ni con
las comprobaciones de antigüedad del monitor.

SQLite se copia mediante su API de backup, incluyendo WAL. Los otros árboles
de archivos requieren estabilidad antes/después de la lectura y se rechazan si
cambian durante varios intentos. Son snapshots por almacenamiento, no una única
transacción entre todas las aplicaciones. Si se exige una hora de corte exacta
entre sistemas, corresponde acordar una ventana de mantenimiento.

## Ejecución y comprobación

Solo después de que el operador autorice expresamente el contenido sensible y
el destino externo, desde una sesión root del VPS:

```sh
python3 /usr/local/sbin/dojirapp-full-backup.py backup
python3 /usr/local/sbin/dojirapp-full-backup.py restore-test
```

El segundo comando descarga la copia externa, valida partes y checksum, descifra
y extrae rutas seguras, verifica archivos y SQLite y carga PostgreSQL/Redis en
contenedores desechables sin red, con límites de memoria y sin puertos públicos.
Comprueba nueve tablas de negocio y la carga del RDB. No escribe en la base
activa ni envía correos. Elimina solamente sus propios contenedores y temporales.
Los archivos cifrados locales permanecen en `/root/backups/full/`.

La programación se instala desde `dojirapp-backup-recovery.cron` después de
comprobar una ejecución real. El día 2 de cada mes a las 05:15 de Chile se
ejecuta `backup-and-restore`, que ensaya el manifiesto recién publicado. La copia
y el ensayo requieren al menos 3 GiB libres. Los últimos 15 resultados de cada
fase se guardan en `/var/lib/dojirapp-backup/`.
El éxito imprime únicamente metadatos; no muestra valores de configuración,
contenido de documentos ni filas de usuarios. Los registros usan los tags
`dojirapp-full-backup` y `dojirapp-full-restore-test`.

Pruebas sin datos productivos, desde la raíz:

```sh
python3 deploy/server/test_full_backup.py
node --test deploy/backup-worker/backup.test.mjs
```

Este ensayo acredita recuperación de los almacenes y configuración inventariados.
La activación de un VPS sustituto, DNS/TLS, OAuth y pruebas de negocio en el
servidor de reemplazo siguen la guía operativa y necesitan su propia validación.
No incluye recuperar desde el proveedor un dominio, una cuenta o una llave perdida.

## Ensayo real comprobado

El 26 de octubre de 2026 el operador autorizó expresamente la copia sensible
cifrada y su destino. Se creó y subió `archive-dojirapp-20261026T134316Z-e691fbbe`,
94.437.763 bytes, con 1.985 archivos inventariados y tres bases SQLite. Después
se descargó desde Cloudflare y pasó checksums, descifrado, extracción segura,
integridad SQLite y carga de PostgreSQL/Redis en contenedores sin red. No se
restauró producción, no se detuvo ningún servicio ni se enviaron correos.

El endpoint separado de archivos completos quedó en la versión del worker
`3f4b09ac-3a04-4ef5-b693-1a7e2c48249f`. En ese primer ensayo las copias completas
eran manuales. La frecuencia mensual se basa en el tamaño observado y la
retención externa de 90 días.
