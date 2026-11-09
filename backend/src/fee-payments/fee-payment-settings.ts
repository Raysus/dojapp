import type { Prisma } from '@prisma/client';

const DEFAULT_FEE_PERCENT = 0;
export const MARKETPLACE_FEE_SETTING_ID = 'default';
export const MFA_REQUIRED_FOR_PAYMENTS =
  'Activa la verificación en dos pasos en tu cuenta antes de conectar Mercado Pago.';

export function appUrl() {
  return (process.env.APP_PUBLIC_URL?.trim() || 'https://dojirapp.cl').replace(
    /\/+$/,
    '',
  );
}

export function apiUrl() {
  return (process.env.API_PUBLIC_URL?.trim() || `${appUrl()}/api`).replace(
    /\/+$/,
    '',
  );
}

export function oauthRedirectUri() {
  return `${apiUrl()}/payments/mercadopago/oauth`;
}

/** Dojirapp's share of each monthly fee paid online, in percent. */
function marketplaceFeePercent() {
  const value = Number(process.env.MP_MARKETPLACE_FEE_PERCENT);
  return Number.isFinite(value) && value >= 0 && value < 20
    ? value
    : DEFAULT_FEE_PERCENT;
}

export async function readMarketplaceFeePercent(
  db: {
    marketplaceFeeSetting: Pick<
      Prisma.TransactionClient['marketplaceFeeSetting'],
      'findUnique'
    >;
  },
) {
  const setting = await db.marketplaceFeeSetting.findUnique({
    where: { id: MARKETPLACE_FEE_SETTING_ID },
    select: { feeBasisPoints: true },
  });
  return setting ? setting.feeBasisPoints / 100 : marketplaceFeePercent();
}

export function marketplaceFee(amountCents: number, feePercent: number) {
  return Math.round((amountCents * feePercent) / 100);
}
