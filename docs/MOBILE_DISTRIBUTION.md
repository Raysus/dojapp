# Instalación y distribución de Dojirapp en teléfonos

## Diagnóstico comprobado

La APK pública examinada el 26 de octubre de 2026 corresponde a
`com.dojapp.app`, versión `1.0.1`, código `2` (23.614.802 bytes).
Su SHA-256 es
`22bd4b8ed4201b9cf06f16be574df5b167be9f60fdd50c286320cedab392352e`.
El manifiesto compilado tiene `debuggable=true` y el certificado extraído del
bloque de firma es `CN=Android Debug, O=Android, C=US`, con huella SHA-256
`C74A8F82E4939EECC00F8A0007F5FA93674A499CA508411FE22F3970AA7065AE`.
Es una compilación de pruebas; no debe presentarse como una edición de producción.
La lectura del certificado y la integridad ZIP no son un análisis antimalware
ni una certificación de Google Play Protect.

La configuración embebida carga `https://dojirapp.cl`, sin tráfico HTTP ni
contenido mixto. El manifiesto fusionado declara Internet, avisos, biometría,
estado de red, mantenimiento de CPU para avisos, recepción FCM y un permiso
interno de receptores. No declara lectura de SMS ni servicio de accesibilidad.
Esto descarta esos permisos como explicación de este archivo concreto; no
identifica por sí solo el motivo del aviso reportado.

El workflow anterior copiaba `app-debug.apk` al archivo público incluso cuando
podía generar un AAB de producción. Una clave debug generada en un runner nuevo
puede cambiar entre compilaciones, impidiendo actualizar instalaciones anteriores.
La consulta de CI solo encontró configuración Firebase; no encontró los cuatro
secretos de firma indicados abajo. No se consultaron sus valores.

## Solución inmediata disponible para las familias

Abrir `https://dojirapp.cl/instalar` desde el teléfono y seguir la instalación web:

- Android: menú de Chrome → Instalar aplicación o Agregar a pantalla principal.
  Si el navegador ofrece el botón de instalación, usar **Instalar app web**.
- iPhone: abrir en Safari → Compartir → Agregar a inicio y, si aparece,
  Abrir como app web. Entrar desde el ícono con la cuenta habitual.

Esta vía no instala una APK ni requiere desactivar Play Protect o las protecciones
Samsung. Los avisos dependen del navegador, del sistema y de sus permisos; las
funciones nativas no deben darse por equivalentes sin probarlas en cada plataforma.
La guía mantiene la descarga Android como alternativa desplegable, identificando
la edición 1.0.1 de pruebas. No elimina ni reemplaza las instalaciones existentes.

## Cómo distinguir los avisos Android

### Aplicación desconocida o envío a análisis

Un aviso de aplicación desconocida puede pedir que Google la analice. Es distinto
de una detección de aplicación dañina. Permitir el análisis ofrecido por Google
no equivale a desactivar la protección. Registrar el texto exacto, modelo,
versión de Android, versión de Dojirapp y origen de la descarga. No prometer que
cambiar el nombre del archivo o firmarlo como release quite el aviso.

### Aplicación dañina o bloqueo de Play Protect

Detener la instalación y usar la app web. Revisar el APK exacto, firma, permisos,
dependencias y comportamiento antes de concluir que es un falso positivo. Si la
revisión lo justifica, presentar una apelación a Google con el paquete, huella,
versión y evidencia del mensaje. Una apelación no sustituye corregir un problema
real y no es el trámite apropiado para todos los avisos de aplicación desconocida.

### Samsung Auto Blocker o política del dispositivo

Samsung puede bloquear aplicaciones procedentes de fuentes no autorizadas aunque
su firma sea válida. La firma release no elimina esa política. Ofrecer la app web
o una distribución admitida por el dispositivo. En teléfonos administrados,
consultar al administrador. La solución de Dojirapp no debe exigir desactivar
Play Protect ni Auto Blocker.

### Paquete incompatible, corrupto o actualización rechazada

Comprobar que se usa la APK completa del sitio oficial y que el teléfono cumple
Android 7/API 24 o posterior. Esta APK apunta a API 36; no corresponde atribuir
su bloqueo al aviso de un target antiguo sin verificar el archivo recibido.
Revisar espacio disponible, paquete, código de versión, compatibilidad de firma
y restricciones de downgrade. Una firma distinta puede impedir actualizar
`com.dojapp.app`, aun con el mismo nombre visible.

Antes de desinstalar, sincronizar y verificar los borradores pendientes y conservar
lo que requiera intervención manual. La cuenta y los datos confirmados del servidor
permanecen, pero desinstalar puede borrar borradores, sesión y configuración local.
Conservar la app actual o usar la web mientras se acuerda la migración.

## Preparar Android para distribución de producción

1. Designar al titular de la app y crear o recuperar una clave de producción
   permanente bajo su control. Respaldar de forma cifrada el keystore y sus
   credenciales y comprobar su recuperación. No usar la clave debug ni generar
   otra clave de producción en cada ejecución.
2. Configurar en GitHub los secretos `ANDROID_KEYSTORE_BASE64`,
   `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` y `ANDROID_KEY_PASSWORD`.
   No incluir sus valores en Git, documentación, logs o capturas.
3. Definir la transición desde la firma debug existente. Una nueva firma no
   garantiza una actualización sobre aquella instalación. Evaluar recuperación
   de la clave antigua y opciones compatibles de firma/rotación; si se necesita
   reinstalar, proteger primero los borradores y ensayar la transición en un
   teléfono de pruebas. No anunciar una actualización transparente sin probarla.
4. Para la próxima edición, incrementar `versionCode` por encima de 2 en
   `frontend/mobile-version.json`, actualizar la versión y comprobar que APK y
   manifiesto público se publican juntos. No anunciar una nueva APK antes de
   verificar su archivo y su firma.
5. Ejecutar manualmente el workflow con `build_android=true`. El job ahora exige
   los cuatro secretos, genera `assembleRelease` y `bundleRelease`, valida la
   firma con `apksigner`, rechaza el certificado Android Debug y el manifiesto
   depurable y comprueba el identificador del paquete. Solo empaqueta el APK
   release y el AAB. No hay fallback a debug. Un fallo del job solicitado bloquea
   el despliegue; una publicación web que omite Android conserva la APK anterior.
6. Revisar la huella del certificado en el log y probar instalación limpia y
   actualización, teclado, permisos y avisos en dispositivos reales. El control
   criptográfico y el build de una nueva APK quedan pendientes hasta configurar
   las credenciales y disponer del entorno Android.
7. Para distribución habitual, preparar Google Play: acceso al titular, identidad
   verificada, firma/Play App Signing, ficha, política de privacidad, declaraciones
   de datos/permisos y pruebas/revisión exigidas por la cuenta. Coordinar el
   certificado de Play con cualquier distribución directa: la clave de subida
   puede ser distinta de la clave que firma lo instalado en los teléfonos.
   Verificar también los requisitos vigentes de identidad/registro Android para
   distribución fuera de Play según el país. La aceptación no está garantizada.

Los scripts locales `build-apk.sh` y `build-apk.ps1` siguen siendo herramientas
para desarrollo y generan debug. Sus archivos no son los entregables de
producción del workflow corregido.

## iPhone

Una APK de Android no es un paquete de iOS. La app web es la vía disponible sin
publicar una app nativa. El proyecto Capacitor iOS del repositorio no demuestra
que exista una edición firmada, probada o aprobada para iPhone.

Para una app nativa se requiere compilar con Xcode/macOS, configurar el equipo,
identificador, certificados, perfiles, capacidades y avisos de iOS, y usar la cuenta
Apple Developer y App Store Connect del titular. TestFlight permite distribuir
betas; los grupos externos requieren la revisión correspondiente. App Store es la
vía habitual para la edición pública. Las alternativas de distribución dependen
de requisitos y regiones; no asumir que enviar un IPA por un enlace funciona
para las familias en Chile. Validar las reglas de funcionalidad mínima y de
privacidad antes de presentar el contenedor web; disponer de un proyecto Capacitor
no garantiza la aprobación de Apple.

## Fuentes oficiales

- [Google: tipos de avisos de Play Protect y vías de revisión](https://developers.google.com/android/play-protect/warning-dev-guidance).
- [Android: firma de aplicaciones y claves de distribución](https://developer.android.com/studio/publish/app-signing).
- [Android: verificación de desarrolladores](https://developer.android.com/developer-verification).
- [Samsung: Auto Blocker](https://docs.samsungknox.com/admin/fundamentals/whitepaper/samsung-knox-mobile-security/system-security/samsung-auto-blocker/).
- [Apple: agregar un sitio a la pantalla de inicio](https://support.apple.com/es-cl/guide/iphone/iph42ab2f3a7/ios).
- [Apple: TestFlight](https://developer.apple.com/testflight/).
- [Apple: requisitos de revisión](https://developer.apple.com/app-store/review/guidelines/).
