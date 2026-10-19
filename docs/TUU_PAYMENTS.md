# Tuu Pago Online en Dojirapp

## Alcance

Cobro puntual de ingresos asociados a un alumno: mensualidad, inscripción/matrícula y examen. La escuela recibe el pago en su propia cuenta Tuu. Mercado Pago sigue disponible. No se implementó POS físico ni cobro automático recurrente Tuu; los mandatos siguen siendo de Mercado Pago.

- Profesor → Mensualidades: Mercado Pago aparece como conexión sencilla por autorización. Tuu ofrece un asistente de tres pasos: solicitar habilitación, ingresar datos, revisar y activar. Permite guardar sin activar y deshabilitar nuevos pagos sin borrar la cuenta. Requiere rol de profesor de la escuela y MFA activo. La configuración queda auditada y se notifica a los profesores.
- Profesor → Caja → Ingreso → categoría Inscripción o Examen: elegir alumno y desmarcar «Ya lo cobré» para solicitar el pago. La asignación se valida contra la escuela en el servidor. No genera automáticamente cobros al aprobar una inscripción o convocar a examen: el profesor define el importe.
- Alumno independiente o apoderado responsable → Pagos: elegir proveedor, ingresar teléfono del pagador y continuar al checkout del proveedor. Menores y perfiles administrados/compartidos no pueden iniciar pagos por sí mismos. Otros apoderados mantienen consulta sin iniciar pagos.
- Profesor → Mensualidades → consultar últimos intentos Tuu: referencia, monto, estado y ambiente; nunca claves ni enlaces de checkout del pagador.
- Las familias conservan la referencia del intento y pueden imprimir el registro desde la pantalla de resultado. No es boleta/factura tributaria.

## Asistente para el profesor

El profesor puede completar la configuración por sí mismo. El primer paso enlaza al sitio de Tuu y a sus instrucciones oficiales para solicitar Pago Online. El segundo solicita las credenciales de prueba o producción entregadas por Tuu; no usa la API key de un POS. El tercero resume cuenta/modalidad, distingue datos guardados de conexión comprobada y exige confirmación explícita para habilitar simulaciones o cobros reales. También permite guardar los datos con los nuevos pagos deshabilitados.

La clave permanece solo en memoria mientras el formulario está abierto; se limpia al cancelar, cambiar de escuela/ambiente o guardar. El navegador no recupera la clave guardada. La activación mantiene los controles existentes de profesor y MFA en el servidor. Guardar los datos no ejecuta ni valida un pago automáticamente; un pago se considera confirmado por el callback firmado.

El listado de intentos tiene estados en español y muestra cuando todavía no hay intentos. La activación de Pago Online y la entrega de credenciales siguen dependiendo de Tuu. No se simula una autorización OAuth de Tuu.

## Credenciales y activación

Para producción, Tuu debe habilitar Pago Online y proporcionar `account_id` y `secret_key` para cada comercio. Para comenzar en sandbox, la guía oficial publica una cuenta, llave y tarjetas de prueba; no exige obtener credenciales privadas previamente. No usar la API key de un POS como clave de Pago Online. La integración usa los endpoints fijos oficiales:

- Prueba: `https://frontend-api.payment.haulmer.dev/v1/payment`
- Producción: `https://core.payment.haulmer.com/api/v1/payment`
- Callback: `${API_PUBLIC_URL}/payments/tuu/notifications` (normalmente `https://dojirapp.cl/api/payments/tuu/notifications`). Requiere HTTPS.

Las claves se cifran con la configuración AES-GCM existente (`MFA_ENCRYPTION_KEY`). No hay claves Tuu en variables públicas ni en el frontend. Cada intento conserva una copia cifrada de la clave y del identificador de cuenta para validar confirmaciones tardías tras una rotación/deshabilitación. Deshabilitar la cuenta detiene nuevos intentos sin perder confirmaciones anteriores.

Las cuentas públicas de prueba conocidas no se aceptan en el ambiente de producción. El ambiente se conserva en cada intento; una confirmación de sandbox **nunca** modifica el estado, fecha de pago o ingreso del libro de Caja. Las simulaciones pendientes se pueden cerrar explícitamente por un profesor; las reales no se liberan de esta manera.

No se descuenta automáticamente la comisión de Dojirapp que utiliza Mercado Pago: Tuu aplica las condiciones que tenga la escuela en su contrato. No se introducen cambios en cobros del plan de la plataforma ni en la tienda.

## Confirmación y concurrencia

La notificación POST pública admite los campos escalares `x_` de JSON o formulario URL encoded (parser estándar de Nest/Express). Verifica HMAC-SHA256 con comparación constante, orden ASCII y concatenación clave+valor, excluyendo `x_signature`. Exige coincidencia de cuenta, referencia, CLP y monto exacto. Solo `completed` confirma pago; `failed` rechaza y `pending` conserva la espera.

Una redirección GET o un parámetro del navegador **nunca** liquida la deuda. La página de retorno consulta el estado local autenticado; Tuu debe entregar el callback. No se inventó un endpoint de consulta/reembolso que la documentación de Pago Online no especifica.

Reserva del intento y liquidación usan bloqueo de fila del movimiento. No se abren simultáneamente intentos de proveedores distintos para un cobro real pendiente; se reutiliza el enlace existente del mismo pagador. Un mandato mensual pendiente/autorizado impide abrir un pago real Tuu para esa mensualidad. La creación de un mandato revisa los intentos reales Tuu pendientes bajo bloqueo de escuela. Simulaciones y pagos reales se aíslan.

La confirmación y actualización de Caja son una transacción. Los callbacks repetidos no duplican ingresos y un `pending` o `failed` tardío no revierte un `completed`. Si llega dinero para un cobro cancelado, modificado o ya pagado, se conserva el pago con `completed_requires_review`, auditoría y aviso al profesor; no se vuelve a incrementar la Caja. El registro de devolución/conciliación sigue siendo responsabilidad de la escuela con Tuu.

Los movimientos con intentos Tuu no se pueden borrar; los reales pendientes impiden modificar monto/estado hasta resolverlos. Los cambios financieros se serializan con los callbacks. No hay caducidad local que permita cobrar de nuevo una operación cuyo resultado se desconoce.

## Indisponibilidad y conciliación

Timeout, HTTP inesperado o respuesta sin un enlace HTTPS del proveedor conservan el intento como `requires_review`. No se reintenta automáticamente una creación incierta. Se muestra la referencia en el listado del profesor y se envía aviso para consultar a Tuu. No marcarlo como fallido ni cobrarlo nuevamente sin resolverlo con el proveedor. Tuu puede reenviar la notificación firmada a la URL de callback.

La documentación oficial no especifica el esquema JSON de respuesta de creación. El cliente admite `url`, `payment_url`, `redirect_url` y una cabecera HTTP Location; rechaza respuestas desconocidas. Solo admite enlaces HTTPS bajo dominios Tuu/Haulmer, separados por ambiente, y no sigue redirecciones al enviar la solicitud firmada.

## Estado de validación externa

Se revisó la documentación pública de [Pago Online](https://developers.tuu.cl/docs/payment-intent), las guías de POS, reportes, ubicaciones, integración Android, impresión, publicación y la referencia de pago remoto. Pago Online y POS usan contratos distintos; la generación de API key en Workspace no documenta su equivalencia con la llave secreta de Pago Online. No se encontró un flujo OAuth público para este último.

En la revisión del 16 de octubre de 2026 se repitió la creación de un intento **solo sandbox**, con la cuenta y llave públicas de la guía, JSON, `X-REDIRECT: false`, referencia nueva y firma HMAC-SHA256. Tanto el entorno local como el servidor de producción recibieron HTTP 403 y contenido HTML (179 bytes), sin JSON de creación. Una consulta HEAD a la misma ruta respondió 404; esto no valida un POST ni identifica la causa del 403. No se configuró una escuela ni se completó un pago o cargo real. El bloqueo se mantiene sin causa confirmada; no demuestra que las credenciales públicas necesiten habilitación privada.

El pendiente es obtener una respuesta válida de creación, confirmar su esquema y ejecutar aprobación, rechazo, cancelación, callback repetido y retorno. Si el POST documentado sigue bloqueado, corresponde consultar al soporte técnico de Tuu con ambiente, ruta, método, hora y HTTP, sin compartir claves ni datos personales. El cliente registra solo ambiente y estado HTTP de rechazos; no registra cuerpos, claves ni datos del pagador. La compilación y las suites existentes no validan el cobro Tuu extremo a extremo.

## Persistencia

Migración aditiva `20261022120000_tuu_payments`: enum específico `FeePaymentProvider`, campos adicionales en `FeeCheckout` con proveedor predeterminado Mercado Pago, y tabla `DojoTuuAccount`. No convierte cuentas ni historial existentes. Ninguna escuela tiene Tuu habilitado automáticamente después del despliegue.

## Conservación del APK durante el despliegue

Si GitHub no entrega un artefacto Android por falta de cuota, el despliegue conserva el APK publicado previamente e incluye esa copia en la imagen web. El manifiesto apunta a una URL con la referencia del despliegue para evitar errores 404 guardados por el CDN. La versión del APK conservado no se incrementa. Cuando CI entrega un APK nuevo, se publica ese archivo y se actualiza la copia de respaldo después de comprobar la salud del servicio.

Las llamadas Docker que podrían leer la entrada estándar no consumen el script enviado por SSH; la comprobación de versión y la escritura de los marcadores de despliegue se ejecutan completas.

## Pausa temporal — 19 de octubre de 2026

La comprobación del sandbox `frontend-api.payment.haulmer.dev/v1/payment` sigue devolviendo HTTP 403 HTML de Microsoft Azure Application Gateway, incluso antes de validar el cuerpo vacío. No se creó ningún pago real. No se puede completar una validación de punta a punta en estas condiciones.

`TUU_AVAILABLE=false` bloquea nuevas activaciones y checkouts desde el servidor. La interfaz de configuración informa la pausa y los pagos de alumnos/apoderados no ofrecen Tuu. Los callbacks, estados y comprobantes de intentos anteriores se conservan. Mercado Pago y el registro de transferencias/efectivo siguen disponibles según la configuración de la escuela.

Para reabrir: resolver el acceso con Tuu, validar creación, retorno, firma del callback, conciliación e idempotencia en sandbox; después cambiar la disponibilidad del backend y el aviso de la interfaz en el mismo despliegue. No habilitarlo solamente cambiando un registro de escuela.
