import { createSign } from 'node:crypto';
import type { PushMessage } from './push.rules';

type ServiceAccount = {
  client_email: string;
  private_key: string;
  project_id: string;
};

export type FcmResult = 'sent' | 'drop' | 'fail' | 'skip';

let cachedToken: { value: string; exp: number } | null = null;

function account(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    if (!parsed.client_email || !parsed.private_key || !parsed.project_id)
      return null;
    return parsed as ServiceAccount;
  } catch {
    return null;
  }
}

function signJwt(service: ServiceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(
    JSON.stringify({ alg: 'RS256', typ: 'JWT' }),
  ).toString('base64url');
  const claim = Buffer.from(
    JSON.stringify({
      iss: service.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  ).toString('base64url');
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  signer.end();
  return {
    jwt: `${header}.${claim}.${signer.sign(service.private_key).toString('base64url')}`,
    exp: now + 3600,
  };
}

async function accessToken(service: ServiceAccount) {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.exp - 60 > now) return cachedToken.value;
  const signed = signJwt(service);
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: signed.jwt,
    }),
  });
  if (!response.ok) return null;
  const body = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!body.access_token) return null;
  cachedToken = {
    value: body.access_token,
    exp: now + (body.expires_in ?? 3600),
  };
  return body.access_token;
}

function shouldDrop(status: number, body: string) {
  return (
    status === 404 ||
    status === 410 ||
    body.includes('UNREGISTERED') ||
    body.includes('NOT_FOUND')
  );
}

export async function sendFcm(
  token: string,
  message: PushMessage,
): Promise<FcmResult> {
  const service = account();
  if (!service) return 'skip';
  try {
    const bearer = await accessToken(service);
    if (!bearer) return 'fail';
    const response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${service.project_id}/messages:send`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bearer}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: message.title, body: message.body },
            data: { url: message.url },
          },
        }),
      },
    );
    if (response.ok) return 'sent';
    const body = await response.text();
    return shouldDrop(response.status, body) ? 'drop' : 'fail';
  } catch {
    return 'fail';
  }
}
