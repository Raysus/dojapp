# Comisiones de pagos de escuelas

## Acceso

- Profesor de la escuela: Mensualidades → Lo que recibe tu escuela. Solo operaciones de su escuela.
- Administrador: Planes → Comisiones de Dojirapp. Resumen de todas las escuelas.
- Landing: pregunta «¿Cómo recibe los pagos la escuela?».

Se conservan JWT, permisos de profesor por escuela y permisos globales de administrador. Las consultas no devuelven tokens, datos de tarjetas ni información del pagador. No se modifican deudas al consultar el detalle financiero.

## Cobro automático

Se eliminó el reintento de creación de suscripción sin `marketplace_fee`. Si el proveedor rechaza o no confirma la solicitud, se muestra un error; no se crea una segunda solicitud omitiendo la comisión. Las suscripciones existentes no se cancelan ni se modifican automáticamente. En nuevos mandatos se conserva la comisión solicitada; los antiguos mantienen una estimación hasta consultar el detalle del proveedor.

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
