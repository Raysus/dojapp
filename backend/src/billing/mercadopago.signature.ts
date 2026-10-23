import { createHmac, timingSafeEqual } from 'node:crypto';

type SignatureInput = {
  secret: string;
  signature: string | undefined;
  requestId: string | undefined;
  dataId: string | undefined;
};

function parseSignature(header: string) {
  const parts = Object.fromEntries(
    header.split(',').map((part) => {
      const [key, ...rest] = part.split('=');
      return [key.trim(), rest.join('=').trim()];
    }),
  );
  return {
    ts: parts.ts as string | undefined,
    v1: parts.v1 as string | undefined,
  };
}

function manifest(
  dataId: string | undefined,
  requestId: string | undefined,
  ts: string,
) {
  let out = '';
  if (dataId) out += `id:${dataId};`;
  if (requestId) out += `request-id:${requestId};`;
  return `${out}ts:${ts};`;
}

function sameHex(a: string, b: string) {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return (
    left.length === right.length &&
    left.length > 0 &&
    timingSafeEqual(left, right)
  );
}

/** Mercado Pago signs `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` with the webhook secret. */
export function isValidMercadoPagoSignature({
  secret,
  signature,
  requestId,
  dataId,
}: SignatureInput) {
  if (!signature) return false;
  const { ts, v1 } = parseSignature(signature);
  if (!ts || !v1) return false;
  // The docs ask for a lowercased data.id while the official SDKs sign it as received; accept both.
  const candidates = new Set([dataId, dataId?.toLowerCase()]);
  for (const id of candidates) {
    const expected = createHmac('sha256', secret)
      .update(manifest(id, requestId, ts))
      .digest('hex');
    if (sameHex(expected, v1)) return true;
  }
  return false;
}
