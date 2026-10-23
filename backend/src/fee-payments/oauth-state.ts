import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

const STATE_TTL_MS = 15 * 60 * 1000;

export type OAuthState = { dojoId: string; userId: string };

function sign(payload: string) {
  return createHmac('sha256', `mp-oauth:${process.env.JWT_SECRET ?? ''}`)
    .update(payload)
    .digest('base64url');
}

/** Opaque, signed and short-lived value that ties the Mercado Pago consent back to the school and sensei. */
export function createOAuthState(
  { dojoId, userId }: OAuthState,
  now = Date.now(),
) {
  const payload = Buffer.from(
    JSON.stringify({
      d: dojoId,
      u: userId,
      i: now,
      e: now + STATE_TTL_MS,
      n: randomBytes(8).toString('hex'),
    }),
  ).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function readOAuthState(
  state: string | undefined,
  now = Date.now(),
): (OAuthState & { issuedAt: number }) | null {
  const [payload, signature] = (state ?? '').split('.');
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given))
    return null;
  try {
    const data = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as {
      d?: string;
      u?: string;
      i?: number;
      e?: number;
    };
    if (!data.d || !data.u || !data.i || !data.e || data.e < now) return null;
    return { dojoId: data.d, userId: data.u, issuedAt: data.i };
  } catch {
    return null;
  }
}
