# Acceso unificado del mantenedor

Caddy entrega todas las solicitudes del mantenedor a `mantenedor-gateway:3010`.
Solo el formulario de entrada y sus recursos visuales son públicos. La API,
la configuración de sitios y las consultas de monitoreo requieren una sesión.
El gateway valida la cuenta contra Dojirapp y consulta el rol vigente antes de
entregar contenido. Los JWT y refresh tokens permanecen en memoria del servidor;
el navegador solo recibe una cookie Secure, HttpOnly, SameSite=Lax y sin Domain.
Las sesiones duran como máximo dos horas y vencen tras 15 minutos sin actividad.
Reiniciar el gateway cierra las sesiones; no se guardan contraseñas.

Una cuenta ADMIN de Dojirapp puede entrar a los paneles de OIKKA e Isshin. Se
selecciona su cuenta local por correo; si no existe, se utiliza el propietario
configurado mediante ADMIN_EMAIL. El adaptador reemplaza las sesiones que usan `req.session.userId` por el acceso
central. Antes de instalarlo en cada repositorio externo, verificar que ese campo
corresponda exclusivamente a administración; si también representa miembros,
separar sus sesiones y agregar esa regresión en el sitio antes de activar SSO.
Las sesiones administrativas anteriores deben iniciar sesión nuevamente.
El pase se entrega por POST, tiene 30 segundos de vigencia, está asociado al sitio
y se consume una sola vez mediante una llamada interna autenticada.
Los paneles verifican la sesión central en cada petición; al salir de cualquiera
de los tres paneles, los demás pierden acceso en su siguiente solicitud.

## Instalación

1. Crear en el servidor `secrets/mantenedor-sso` con al menos 32 bytes aleatorios,
   dentro de una carpeta con permisos 700. El archivo puede tener permisos 444
   para que el usuario no privilegiado del gateway pueda leer su montaje.
   Nunca versionarlo, imprimirlo ni enviarlo al cliente.
2. Aplicar el instalador (copia el adaptador a `server/` y se detiene sin cambios
   si no reconoce los puntos de integración):
   `python3 install-panel-sso.py /opt/dozai/oikka-chile oikka` y
   `python3 install-panel-sso.py /opt/dozai/isshinryutemuco isshin`.
3. Montar el secreto en los tres servicios como indica docker-compose.yml.
4. Construir y activar gateway, OIKKA e Isshin; validar Caddy y recargarlo al final.
   Mantener la autenticación anterior activa hasta que los tres servicios estén listos.
5. Verificar `/` = 200 con formulario, sin `WWW-Authenticate`, y `/config.js`,
   `/ops.js`, `/api/admin/users`, `/probe/dojirapp/health/db` = 401 sin sesión.
   `/internal/*` no debe ser accesible públicamente.

Pruebas del gateway: `node --test deploy/mantenedor-gateway/server.test.mjs`.
La revocación de rol se comprueba consultando `/users/me`, sin confiar solo en
los claims del JWT. No se refrescan sesiones silenciosamente al vencer.

El despliegue habitual de Dojirapp solo sincroniza backend y frontend. Publicar
estos archivos en Git no activa SSO: la instalación en los repositorios de ambos
sitios, el secreto compartido y la recarga de Caddy constituyen una entrega
coordinada separada. Antes de retirar el acceso anterior, confirmar las pruebas
sin sesión, el ingreso ADMIN, la salida y la revocación en los tres paneles.
Caddy espera al healthcheck del gateway al arrancar mediante Compose.

Regresiones del instalador con sitios temporales:
`python3 deploy/sso/test_install_panel_sso.py`.

Cada publicación de OIKKA e Isshin debe ejecutar el instalador **después del
rsync y antes de construir la imagen**. Sin ese paso, una sincronización puede
reemplazar `server/index.ts` y dejar el adaptador desconectado. Los scripts
`scripts/deploy-oikka.sh` y `scripts/deploy-isshin.sh` de esos repositorios ya
incluyen el paso. Comprobar después que `/admin/noticias` sin sesión redirige
al mantenedor y que el antiguo login por contraseña no concede una sesión.

El adaptador actual inicia auditoría central antes de las escrituras de
publicaciones, medios, eventos y cuenta; registra el resultado HTTP con la
identidad central. Si no puede iniciar el registro, no ejecuta el controlador.
