# Comisiones de pagos de escuelas

## Acceso

- Profesor de la escuela: Mensualidades → Lo que recibe tu escuela. Solo operaciones de su escuela.
- Administrador: Planes → Comisiones de Dojirapp. Resumen de todas las escuelas.
- Mantenedor: Finanzas → Planes. Edición del precio mensual de Escuela y Honbu y de la comisión de Dojirapp.
- Landing: pregunta «¿Cómo recibe los pagos la escuela?».

Se conservan JWT, permisos de profesor por escuela y permisos globales de administrador. Las consultas no devuelven tokens, datos de tarjetas ni información del pagador. No se modifican deudas al consultar el detalle financiero.

## Cobro automático

La comisión de Dojirapp empieza en 0 %. El valor guardado desde el Mantenedor se aplica de inmediato a nuevos intentos y autorizaciones. Antes del primer cambio, la API usa `MP_MARKETPLACE_FEE_PERCENT` como valor inicial. Verifica el porcentaje publicado con `GET /billing/payment-fee`. Mercado Pago aplica la tarifa de la cuenta de la escuela.

Un cambio de precio de Escuela u Honbu se refleja en el catálogo público y las nuevas suscripciones. Los acuerdos vigentes conservan su monto. Si el precio cambió con la página de pago abierta, la aplicación pide revisar el monto actualizado antes de continuar.

Cada mandato guarda el monto de comisión al crearse. Cuando es cero, la solicitud de autorización se envía sin el campo de reparto. Un rechazo del proveedor se informa a la familia para que pueda revisar el intento. Los mandatos antiguos que carecen de un monto registrado muestran una estimación del 1 % histórico hasta consultar el detalle del proveedor.

## Importes y fuentes

La comisión solicitada proviene del intento de cobro guardado, no del porcentaje actual aplicado retroactivamente. En pagos familiares se suman las asignaciones y se cuenta una sola operación.

El detalle financiero es una instantánea mínima del pago consultado con el token de la escuela:

- Comisión de Dojirapp: `application_fee` en `charges_details` (original), o en `fee_details`.
- Comisión devuelta: solo `charges_details.amounts.refunded` de `application_fee`.
- Comisión de Mercado Pago: `fee_details` de tipo `mercadopago_fee`.
- Neto de la escuela: `transaction_details.net_received_amount`.
- Devolución del pago: `transaction_amount_refunded`.

Los campos ausentes permanecen sin confirmar. No se supone que una devolución del pago devuelve proporcionalmente la comisión. No se infiere un depósito bancario ni la disponibilidad del dinero a partir de un pago aprobado. El detalle informado por el proveedor no es una conciliación con la cuenta bancaria de Dojirapp.

Las notificaciones y sincronizaciones habituales actualizan la instantánea de pagos individuales y familiares. Los cargos automáticos consultan su pago subyacente; si falla la consulta, el pago se conserva y el desglose permanece sin confirmar. «Consultar detalle en Mercado Pago» permite actualizar registros antiguos y devoluciones. No inicia cobros ni devoluciones.

## Resumen mensual

Agrupa operaciones por mes de creación en America/Santiago (no por fecha de depósito). Incluye todos los intentos del mes; la comisión solicitada puede incluir intentos pendientes, fallidos o cancelados y no representa ingresos ganados. Los totales informados solo suman importes disponibles. Se muestra la cantidad de operaciones sin confirmar y devoluciones con comisión restituida desconocida. Las simulaciones identificadas se excluyen de los totales reales.

Los datos históricos no se inventan ni se recalculan al migrar. No se hacen pagos reales de validación. Tuu permanece pausado y la APK queda fuera de este cambio.

## Comprobantes

Cuando una mensualidad queda pagada, la familia puede imprimir el registro desde la pantalla de resultado. Este comprobante informativo acredita el pago registrado en Dojirapp. El prestador del servicio gestiona el documento tributario cuando corresponda. En las mensualidades de una escuela, ese prestador es la escuela.

El voucher de tarjeta emitido por el procesador puede tener validez como boleta según el modelo de emisión declarado por el comercio ante el SII. Un recibo informativo de Dojirapp tiene un alcance distinto. [Guía del SII sobre vouchers y boletas](https://www.sii.cl/destacados/boleta_electronica_voucher/)
