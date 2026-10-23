import { FeeAgreementMode } from '@prisma/client';

export type AgreementTerms = { mode: FeeAgreementMode; value: number };

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/** Monthly amount in CLP, or null when there is no plan and the agreement does not set a price. */
export function monthlyAmount(
  planCents: number | null,
  agreement?: AgreementTerms | null,
): number | null {
  if (agreement?.mode === FeeAgreementMode.FIXED_PRICE)
    return Math.max(0, agreement.value);
  if (planCents == null) return null;
  if (!agreement) return planCents;
  if (agreement.mode === FeeAgreementMode.PERCENT_OFF) {
    const percent = Math.min(100, Math.max(0, agreement.value));
    return Math.round((planCents * (100 - percent)) / 100);
  }
  return Math.max(0, planCents - agreement.value);
}

export function agreementLabel(agreement: AgreementTerms): string {
  if (agreement.mode === FeeAgreementMode.PERCENT_OFF)
    return `${agreement.value}% de descuento`;
  const amount = agreement.value.toLocaleString('es-CL');
  if (agreement.mode === FeeAgreementMode.AMOUNT_OFF)
    return `$${amount} de descuento`;
  return `Precio fijo $${amount}`;
}

/** YYYY-MM in Chile, where schools live, so the month turns at local midnight. */
export function chileMonth(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  return `${year}-${month}`;
}

export function nextMonth(period: string): string {
  const [year, month] = period.split('-').map(Number);
  const date = new Date(Date.UTC(year, month, 1));
  return date.toISOString().slice(0, 7);
}

export function periodLabel(period: string): string {
  const [year, month] = period.split('-').map(Number);
  return `${MONTHS[month - 1]} ${year}`;
}

/** Noon UTC like the rest of the cash book, clamped to the last day of short months. */
export function dueDate(period: string, dueDay: number): Date {
  const [year, month] = period.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return new Date(
    Date.UTC(year, month - 1, Math.min(Math.max(1, dueDay), lastDay), 12),
  );
}

export function periodStart(period: string): Date {
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, 1, 12));
}
