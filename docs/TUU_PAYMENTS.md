# Tuu Pago Online en Dojirapp

## Alcance

Cobro puntual de ingresos asociados a un alumno: mensualidad, inscripción/matrícula y examen. La escuela recibe el pago en su propia cuenta Tuu. Mercado Pago sigue disponible. No se implementó POS físico ni cobro automático recurrente Tuu; los mandatos siguen siendo de Mercado Pago.

- Profesor → Mensualidades → Tuu Pago Online: configurar cuenta/ambiente/clave y habilitar. Requiere rol de profesor de la escuela y MFA activo. La configuración queda auditada y se notifica a los profesores.
- Profesor → Caja → Ingreso → categoría Inscripción o Examen: elegir alumno y desmarcar «Ya lo cobré» para solicitar el pago. La asignación se valida contra la escuela en el servidor. No genera automáticamente cobros al aprobar una inscripción o convocar a examen: el profesor define el importe.
- Alumno independiente o apoderado responsable → Pagos: elegir proveedor, ingresar teléfono del pagador y continuar al checkout del proveedor. Menores y perfiles administrados/compartidos no pueden iniciar pagos por sí mismos. Otros apoderados mantienen consulta sin iniciar pagos.
- Profesor → Mensualidades → consultar últimos intentos Tuu: referencia, monto, estado y ambiente; nunca claves ni enlaces de checkout del pagador.
- Las familias conservan la referencia del intento y pueden imprimir el registro desde la pantalla de resultado. No es boleta/factura tributaria.

## Credenciales y activación

Tuu debe habilitar Pago Online y proporcionar `account_id` y `secret_key` para cada comercio y ambiente. No usar la API key de un POS como clave de Pago Online. La integración usa los endpoints fijos oficiales:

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

Se revisó la documentación oficial de [intentos y firmas](https://developers.tuu.cl/docs/payment-intent). La consulta al endpoint oficial de integración, con las credenciales públicas de prueba y sin completar un pago, respondió HTTP 403 de Azure Application Gateway. No se pudo confirmar el esquema real de respuesta ni completar checkout/callback contra el proveedor. No se configuró ninguna cuenta comercial ni se realizaron cargos reales.

Antes de habilitar cobros reales, es necesario que Tuu habilite el acceso y confirmar el flujo sandbox completo con las credenciales entregadas a la escuela: aprobado, rechazado, cancelación, reintentos del callback y retorno. Si Tuu entrega un formato de respuesta distinto, ajustar el adaptador de `tuu.client.ts` con ese contrato. No considerar la compilación ni las suites existentes como validación de cobro Tuu extremo a extremo.

## Persistencia

Migración aditiva `20261022120000_tuu_payments`: enum específico `FeePaymentProvider`, campos adicionales en `FeeCheckout` con proveedor predeterminado Mercado Pago, y tabla `DojoTuuAccount`. No convierte cuentas ni historial existentes. Ninguna escuela tiene Tuu habilitado automáticamente después del despliegue.
