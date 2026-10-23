import type { MpPayment } from '../billing/mercadopago.client';

const money = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : null;

/** Store only financial totals from the authenticated provider response, never its full payload. */
export function paymentFinanceSnapshot(payment: MpPayment) {
  const appCharges =
    payment.charges_details?.filter((c) => c.name === 'application_fee') ?? [];
  const appFees =
    payment.fee_details?.filter((c) => c.type === 'application_fee') ?? [];
  const mpFees =
    payment.fee_details?.filter((c) => c.type === 'mercadopago_fee') ?? [];
  const sum = (values: unknown[]) =>
    values.length && values.every((v) => money(v) !== null)
      ? values.reduce<number>((total, v) => total + money(v)!, 0)
      : null;
  const charged = appCharges.length
    ? sum(appCharges.map((c) => c.amounts?.original))
    : sum(appFees.map((c) => c.amount));
  const returned = sum(appCharges.map((c) => c.amounts?.refunded));
  return {
    version: 1,
    observedAt: new Date().toISOString(),
    status: payment.status,
    liveMode: payment.live_mode ?? null,
    dojirappCharged: charged,
    dojirappReturned: returned,
    mercadoPagoFee: sum(mpFees.map((c) => c.amount)),
    schoolNet: money(payment.transaction_details?.net_received_amount),
    refunded: money(payment.transaction_amount_refunded),
  };
}
