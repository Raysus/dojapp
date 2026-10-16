import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';

export type TuuFields = Record<string, string | number>;

/** Tuu's ASCII key order, key+value concatenation, UTF-8 HMAC-SHA256. */
export function tuuSignature(fields: TuuFields, secret: string): string {
  const input = Object.keys(fields)
    .filter((k) => k.startsWith('x_') && k !== 'x_signature')
    .sort()
    .map((k) => k + String(fields[k]))
    .join('');
  return createHmac('sha256', secret).update(input, 'utf8').digest('hex');
}

export function verifyTuuSignature(fields: TuuFields, secret: string): boolean {
  const supplied = fields.x_signature;
  if (typeof supplied !== 'string' || !/^[a-f0-9]{64}$/.test(supplied))
    return false;
  return timingSafeEqual(
    Buffer.from(supplied, 'hex'),
    Buffer.from(tuuSignature(fields, secret), 'hex'),
  );
}

const ENDPOINTS = {
  sandbox: 'https://frontend-api.payment.haulmer.dev/v1/payment',
  production: 'https://core.payment.haulmer.com/api/v1/payment',
};

@Injectable()
export class TuuClient {
  private readonly logger = new Logger(TuuClient.name);
  async createPayment(
    environment: string,
    fields: TuuFields,
    secret: string,
  ): Promise<string> {
    const endpoint = ENDPOINTS[environment as keyof typeof ENDPOINTS];
    if (!endpoint) throw new BadGatewayException('Ambiente Tuu no válido.');
    try {
      // Never follow redirects with a signed body or send credentials to another host.
      const response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(15_000),
        headers: { 'Content-Type': 'application/json', 'X-REDIRECT': 'false' },
        body: JSON.stringify({
          ...fields,
          x_signature: tuuSignature(fields, secret),
        }),
      });
      let candidate: unknown = response.headers.get('location');
      if (response.ok) {
        const data = (await response.json()) as {
          url?: unknown;
          payment_url?: unknown;
          redirect_url?: unknown;
        };
        candidate = data.url ?? data.payment_url ?? data.redirect_url;
      } else if (![301, 302, 303, 307, 308].includes(response.status)) {
        // Status and environment only: never log request, response body, credentials or payer data.
        this.logger.warn(
          `Tuu payment creation refused: environment=${environment} http=${response.status}`,
        );
        throw new Error('Provider unavailable');
      }
      if (typeof candidate !== 'string' || candidate.length > 4000)
        throw new Error('Missing checkout URL');
      const url = new URL(candidate);
      const domains =
        environment === 'sandbox'
          ? ['haulmer.dev', 'haulmer.com', 'tuu.cl']
          : ['haulmer.com', 'tuu.cl'];
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.port ||
        !domains.some(
          (d) => url.hostname === d || url.hostname.endsWith(`.${d}`),
        )
      )
        throw new Error('Invalid checkout URL');
      return url.toString();
    } catch {
      // Provider errors may echo credentials/customer data; never log or return their raw body.
      throw new BadGatewayException(
        'Tuu no entregó un enlace de pago. No repitas el cobro hasta revisar el intento con la escuela.',
      );
    }
  }
}
