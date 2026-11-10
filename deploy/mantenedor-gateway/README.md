# Historial del mantenedor y ensayo de escrituras

## Alcance

El historial registra las escrituras enviadas desde el mantenedor a administración
y privacidad de Dojirapp, además de inicios de sesión y accesos SSO. No reconstruye
operaciones anteriores a la instalación de cada fuente. Los paneles OIKKA e Isshin
registran sus rutas administrativas instrumentadas mediante el adaptador SSO. Las
llamadas directas a la API solo aparecen si su módulo emite su propio AuditEvent.

Cada entrada contiene fecha, identidad del administrador, acción, clase de recurso,
identificador UUID cuando corresponde, estado y código HTTP. No guarda cuerpos de
solicitud, contraseñas, JWT, cookies, códigos MFA, direcciones IP ni parámetros de URL.
Las lecturas del historial exigen una sesión ADMIN vigente; se filtran por recurso
y resultado y se recorren por cursor en bloques de 50.

Las escrituras registran una entrada antes de contactar la API. Si el almacenamiento
no está disponible, la operación se rechaza sin enviarla. Si se interrumpe una operación,
el registro permanece sin confirmar; no implica que los cambios no hayan ocurrido.
Antes de repetirla, se debe comprobar el recurso. Las entradas pendientes se marcan
sin confirmar al reiniciar el proceso.

## Persistencia

SQLite usa WAL y sincronización FULL en `/data/audit/admin-audit.sqlite`, dentro del
volumen Docker `mantenedor_audit`. El directorio se crea con modo 700 y el archivo con
modo 600, bajo el usuario no privilegiado del contenedor. El volumen permanece al
recrear el servicio y no se sirve como recurso HTTP. No ejecutar `down -v` sobre el
entorno productivo: eliminaría volúmenes persistentes.

## Pruebas

Pruebas unitarias y de interfaz, desde la raíz del repositorio:

```
node --test deploy/mantenedor-gateway/*.test.mjs deploy/sso/panel-sso.test.mjs
```

Las pruebas de interfaz usan `jsdom` instalado entre las dependencias del frontend.

El ensayo real se ejecuta en el VPS con imágenes ya construidas y el cliente
`test-writes.mjs` dentro de `/opt/dozai/mantenedor-gateway/`:

```
python3 scripts/test-mantenedor-isolated.py /opt/dozai
```

`QA_GATEWAY_IMAGE` permite elegir una imagen candidata sin activar producción.
El ejecutor fija las imágenes por digest al comenzar. Crea una red Docker interna,
un PostgreSQL nuevo, una API sin credenciales de servicios externos y un gateway
independiente. No publica puertos ni conecta volúmenes, redes, datos o secretos de
producción. El cliente también verifica explícitamente su destino de ensayo.

El ensayo verifica creación y edición de usuarios, estilos, grados, organizaciones
y sedes; asignación y retiro de alumnos; cambio de plan; resolución de privacidad;
eliminación de datos de prueba; validaciones; permisos; exclusión de credenciales
del historial; y persistencia del registro después de reiniciar el gateway.

Al terminar, incluso ante un fallo, elimina únicamente sus contenedores, volumen
anónimo de PostgreSQL, volumen de auditoría y red con el prefijo `mantenedor-qa-`.

## Centro de operación · versión 8

La navegación incorpora resumen, atención, monitor, errores, respaldos, fichas de
cuentas y sedes, calidad, finanzas, seguridad, contenidos, infraestructura, versión e
informes. Las operaciones anteriores conservan sus rutas y validaciones.

- `operations.mjs` guarda muestras durante 30 días y registros de atención con
  cronología en `OPERATIONS_DB=/data/audit/operations.sqlite`, dentro del volumen
  persistente existente. El fallo repetido exige tres resultados fallidos
  consecutivos. Para un sitio público se cuentan las respuestas HTTP recibidas y
  los intentos sin respuesta se muestran por separado. La disponibilidad y el
  tiempo medio usan las muestras concluyentes de las últimas 24 horas. Las
  muestras de más de tres minutos dejan el estado actual como desconocido.
- Las solicitudes de afiliación OIKKA comparten esa base y cifran sus datos con
  AES-256-GCM y una clave derivada del secreto interno. Solo administradores del
  Mantenedor pueden verlas; se purgan a los 180 días. Las derivaciones a Carlos o
  Chase quedan en auditoría sin copiar datos personales al historial.
- Los sondeos corren en el gateway. Los tres dominios públicos de Cloudflare
  se comprueban desde el VPS. Si la primera conexión falla antes de recibir una
  respuesta HTTP, el gateway intenta otra ruta mediante DNS de `workers.dev`,
  conservando el dominio original y su validación TLS. El Worker de monitoreo
  independiente aporta una comprobación desde fuera del VPS.
- Los registros de atención tienen tipo, prioridad, responsable, vencimiento,
  referencia y evidencia de cierre. No tienen eliminación desde la interfaz.
  El historial de cambios de esos registros se conserva dentro de la ficha.
- Las notas sobre errores y privacidad se guardan separadas de los datos del
  recurso. Son para seguimiento administrativo y nunca deben contener secretos,
  información médica o copias de documentos personales.
- El backend agrega `/admin/registry/users`, paginación y búsqueda en PostgreSQL,
  `/admin/registry/users/:id` y `/admin/registry/summary`. Los conteos y búsquedas
  excluyen las identidades demo reservadas. El catálogo antiguo sigue disponible
  para compatibilidad. Los perfiles existentes siguen exigiendo ADMIN; esta versión
  no concede permisos nuevos a profesores, alumnos o personal de soporte.
- Seguridad muestra sesiones de este gateway, con identificadores públicos
  independientes de la cookie. Revocarlas invalida su acceso SSO. Las sesiones
  independientes de Dojirapp no se inventarían dentro de este inventario. No se
  fuerza MFA sin configurar recuperación; su estado es visible en cada ficha.
- Se proxifica únicamente GET `/errors` y POST `/errors/:uuid/resolve`, con sesión
  ADMIN, control de origen y auditoría de resolución. No se abre `/errors/client`.
- Los CSV contienen las filas del filtro/página indicado, evitan fórmulas y requieren
  registrar la exportación antes de generar la descarga local. No se exportan
  contraseñas, cookies, tokens ni archivos de respaldo.

### Visitas al sitio público

En **Informes → Visitas** se muestran los últimos 7 o 30 días de cargas de páginas
públicas registradas por Caddy para `dojirapp.cl`. Se agrupan cargas del mismo
navegador en visitas estimadas con 30 minutos de inactividad como límite. Se
filtran las precargas y los robots reconocibles. Las rutas con datos dinámicos
permitidas en el informe se agrupan por tipo de página. La salida contiene
únicamente totales, categorías y fechas.

El recuento se limita a los registros conservados y a las cargas que llegan al
servidor. El informe indica si los registros cubren solo parte del período y
advierte cuando la última recopilación tiene más de 75 minutos.

Instalar `deploy/server/dojirapp-traffic.py` en `/usr/local/sbin/` con modo
755 y `deploy/server/dojirapp-traffic.cron` como `/etc/cron.d/dojirapp-traffic`
con modo 644. Ejecutar el recopilador una vez para publicar
`operations-status/traffic.json`. La versión actual de `mantenedor-status.py`
incorpora el resumen a la telemetría que ya lee el Mantenedor. El cron de visitas
actualiza los totales cada 30 minutos.

### Evidencia del servidor

Instalar `deploy/server/mantenedor-status.py` y su módulo
`deploy/server/dojirapp_backup_status.py` en `/usr/local/sbin/`, ambos propiedad
de root. Ejecutar `mantenedor-status.py` cada cinco minutos desde
`/etc/cron.d/mantenedor-status`. El recopilador lee los horarios de cron, los
metadatos de las copias cifradas y los resultados persistentes de restauración,
además de versión, contenedores, disco y memoria. La próxima ejecución se
calcula para horarios diarios y mensuales simples.

Escribe atómicamente `/opt/dozai/operations-status/status.json`, que el gateway
monta solo lectura en `/run/operations`. No se publica como archivo estático;
GET `/api/admin/operations/telemetry` exige ADMIN vigente. Una recopilación con más
de quince minutos se identifica como antigua. Un checksum no prueba restauración:
la evidencia de restauración viene del proceso de ensayo ya instalado.

Los portales externos conservan sus paneles editoriales con SSO. Un CMS común con
versionado, permisos por función, entrega de correos y despliegues desde el panel
requiere integrar esos productores; la interfaz no los declara implementados.


## Permisos por ámbito y auditoría · versión 9

El acceso «Todas las funciones» es visible en la cabecera, además del menú. Se
añaden «Permisos y alcances» y «Auditoría de la aplicación». El catálogo de
capacidades académicas solo ofrece directorio, lectura de mesa y evaluación. No
concede acceso al mantenedor, finanzas ni gestión privada de otra escuela.

Las asignaciones adicionales se suman a los vínculos y funciones existentes.
Para retirar una concesión se revoca, conservando evidencia. Su creación y
revocación se auditan en la misma transacción de PostgreSQL. El acceso delegado
requiere cuenta adulta independiente y verificada y acuerdo vigente. Los roles
de los JWT se contrastan con la cuenta actual en cada petición.

El espacio académico de la app está en `/academico`, accesible desde Mis funciones.
Usa endpoints separados y respuestas mínimas, sin ampliar los guardias de las
rutas de gestión. Al confirmar resultados vuelve a validar permisos dentro de la
transacción que resuelve el examen.

Los portales inician auditoría central antes de noticias, galería, videos, eventos
y edición de cuenta. Se registra sitio, actor central, recurso, UUID cuando
existe y estado HTTP. Un fallo previo de auditoría impide la escritura; una
confirmación perdida queda sin confirmar. Se requiere instalar el nuevo
`panel-sso.ts` y construir los dos portales, además del gateway.

Análisis completo: `docs/design/permisos-y-auditoria.md`. Las pruebas aisladas
verifican límites de organización, observador, examinador sin acceso a finanzas,
revocación, confirmación idempotente y exclusión de campos privados.
