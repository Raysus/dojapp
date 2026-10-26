# Confirmaciones, llegada QR y continuidad de clases

## Familias y alumnos

En **Avisos y recuperaciones**, elige alumno y escuela y abre **Confirmar
asistencia a clase**. Se muestran las clases asignadas de los próximos 14 días,
incluidas las recuperaciones confirmadas. Puedes indicar «Asistiré» o «No asistiré»
hasta **30 minutos antes del comienzo**, en `America/Santiago`. La regla es igual
para clases de mañana y tarde. A la hora límite se cierra; el servidor determina
el plazo incluso si el reloj del dispositivo está equivocado.

Es una intención: no reserva cupo, no cancela una ausencia justificada ni marca
asistencia real. Si cambia el horario, la intención anterior aparece para revisar.
Los cambios simultáneos exigen actualizar antes de guardar otra versión.

El alumno con acceso gestionado por apoderado solo consulta. Puede actuar su
apoderado adulto vinculado o el equipo docente actual de esa escuela. Se vuelven
a comprobar matrícula, asignación, recuperaciones, ausencias y consentimientos
en el servidor al guardar.

## Llegada mediante QR

El profesor abre la fecha y clase en **Asistencia** y pulsa **Generar o renovar QR
de llegada**. Está disponible desde media hora antes hasta el término de la clase
(o 90 minutos desde el inicio si no tiene hora de término). Cada código vence en
dos minutos; renovarlo revoca el anterior.

La familia escanea con la cámara del teléfono, inicia sesión si hace falta, elige
al alumno y escuela correctos y pulsa **Registrar llegada con QR para este alumno**.
El enlace se conserva al iniciar sesión, pasar por MFA o recargar la pantalla de
acceso. La llegada sigue necesitando el botón explícito del alumno seleccionado;
iniciar sesión no registra una llegada automáticamente. El plazo original del
QR no se extiende durante el acceso. La llegada solo se registra con conexión. Si venció, debe pedir el código actual.
El código no contiene identidad del alumno; su secreto viaja en el fragmento del
enlace y solo se almacena su hash en la base. El fragmento se retira tras el registro.
Los QR vencidos se purgan después de un día.

El profesor actualiza los registros, comprueba presencialmente las llegadas,
pulsa **Incorporar al borrador de presentes** y guarda la asistencia habitual.
El QR no acredita presencia física por sí solo: alguien podría compartirlo.
Repetir el mismo registro no crea otra llegada ni otra asistencia.

## Diagnóstico de avisos

En **Mi cuenta → Teléfono**, **Diagnóstico de avisos** muestra intentos propios de
los últimos 30 días. Un ADMIN actual puede consultar todas las cuentas, con
paginación. La API verifica el rol actual en la base, además de la sesión.

- «Aceptado por el proveedor» indica aceptación de FCM o del servicio web push;
  no prueba que el teléfono recibió o mostró el aviso.
- «Registro del dispositivo vencido» requiere volver a activar avisos en ese dispositivo.
- «Transporte sin configurar» requiere revisar FCM/VAPID en el servidor.
- «Fallo temporal» informa un fallo del transporte. Los reintentos dependen del
  flujo de cada aviso; el panel no reenvía mensajes.
- «Intento sin finalizar» puede corresponder a una interrupción antes de registrar resultado.

No guarda tokens, endpoints, contenido ni identificadores de deduplicación. Un fallo
al registrar diagnóstico no impide el intento de envío. No inventa diagnósticos
para avisos enviados antes de esta función. Se purgan registros antiguos al
arrancar y diariamente. La exportación de datos personales incorpora los registros propios.

## Borradores de evaluación teórica

Abre la evaluación autorizada del alumno y pulsa **Abrir evaluación y borrador sin
conexión**. En esa pantalla (`/evaluacion`), inicia el intento con conexión y pulsa
**Preparar evaluación sin conexión**. Espera la confirmación antes de salir.

Las respuestas se guardan en el dispositivo al editarlas y pueden continuar tras
recargar o cerrar la página sin Internet, mientras la sesión siga vigente. Se
separan por cuenta, escuela, alumno e intento. El cuestionario que se descarga no
contiene respuestas correctas. La copia local vence a los siete días; al leer una
copia vencida se elimina. Cerrar sesión expresamente elimina los borradores de
teoría; la caducidad de la sesión los conserva para recuperar el acceso con la
misma cuenta. Usa tu propio dispositivo para trabajar sin conexión.

**Guardar borrador** sin conexión solo guarda en ese dispositivo. Iniciar intento,
guardar en el servidor y **Entregar y corregir** requieren Internet. Volver a tener
conexión no entrega respuestas automáticamente. El servidor vuelve a comprobar
plazos, autorización y versión. Si otra sesión cambió el intento, conserva los
cambios locales y ofrece cargar las respuestas del servidor de forma explícita.
Los intentos supervisados siguen reservados al instructor.

## Despliegue y comprobaciones

La migración `20261103120000_class_participation_diagnostics` crea cuatro tablas;
no elimina datos. El antivirus debe estar configurado y sano antes de activar
la API: ver `deploy/malware-scanner/README.md`. Las copias completas se documentan
en `deploy/server/FULL_RECOVERY.md`.

Desde la raíz:

```sh
npm run check
npm run test:redis
npm run test:malware
npm run test:browser:real
npm run security
```

Los recorridos reales usan una base PostgreSQL desechable, cuentas sintéticas y
proveedores locales de correo/pagos. Comprueban confirmación concurrente, plazo,
permisos, renovación QR, llegada sin asistencia automática y teoría tras una
recarga realmente offline. La vista de teléfono es emulada: no sustituye una
prueba física nueva en Android o iPhone de estas funciones.
