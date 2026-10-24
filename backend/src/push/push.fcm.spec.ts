import { generateKeyPairSync, verify } from 'node:crypto';

describe('FCM transport', () => {
  const previous = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const account = {
    client_email: 'qa@example.invalid',
    project_id: 'disposable-qa',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };
  const message = {
    title: 'Clase',
    body: 'Aviso de prueba',
    url: '/student#eventos',
  };
  let sendFcm: typeof import('./push.fcm').sendFcm;
  let request: jest.SpyInstance<
    ReturnType<typeof fetch>,
    Parameters<typeof fetch>
  >;
  beforeEach(() => {
    jest.resetModules();
    jest.useFakeTimers().setSystemTime(new Date('2026-10-24T12:00:00Z'));
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify(account);
    sendFcm =
      jest.requireActual<typeof import('./push.fcm')>('./push.fcm').sendFcm;
    request = jest.spyOn(globalThis, 'fetch').mockImplementation((url) => {
      const address =
        typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
      return Promise.resolve(
        address.includes('oauth2')
          ? Response.json({
              access_token: 'synthetic-oauth-token',
              expires_in: 3600,
            })
          : Response.json({ name: 'qa-message' }),
      );
    });
  });
  afterEach(() => {
    request.mockRestore();
    jest.useRealTimers();
    if (previous === undefined)
      delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    else process.env.FIREBASE_SERVICE_ACCOUNT_JSON = previous;
  });
  it.each([undefined, '', '{invalid', '{}'])(
    'skips absent or malformed configuration %s',
    async (value) => {
      if (value === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
      else process.env.FIREBASE_SERVICE_ACCOUNT_JSON = value;
      await expect(sendFcm('qa-device', message)).resolves.toBe('skip');
      expect(request).not.toHaveBeenCalled();
    },
  );
  it('signs OAuth assertions, sends only the message contract and reuses the token until expiry', async () => {
    await expect(sendFcm('qa-device', message)).resolves.toBe('sent');
    const calls = request.mock.calls as [string, RequestInit][];
    const body = calls[0][1].body as URLSearchParams;
    const [header, claim, signature] = body.get('assertion')!.split('.');
    expect(
      verify(
        'RSA-SHA256',
        Buffer.from(`${header}.${claim}`),
        publicKey,
        Buffer.from(signature, 'base64url'),
      ),
    ).toBe(true);
    const payload = JSON.parse(Buffer.from(claim, 'base64url').toString()) as {
      aud: string;
      scope: string;
      iss: string;
    };
    expect(payload.iss).toBe(account.client_email);
    expect(payload.aud).toBe('https://oauth2.googleapis.com/token');
    expect(payload.scope).toBe(
      'https://www.googleapis.com/auth/firebase.messaging',
    );
    expect(JSON.parse(calls[1][1].body as string)).toEqual({
      message: {
        token: 'qa-device',
        notification: { title: message.title, body: message.body },
        data: { url: message.url },
      },
    });
    await sendFcm('second-device', message);
    expect(request).toHaveBeenCalledTimes(3);
    jest.advanceTimersByTime(3600_000);
    await sendFcm('third-device', message);
    expect(request).toHaveBeenCalledTimes(5);
  });
  it.each([400, 503])(
    'does not send when OAuth returns HTTP %s',
    async (status) => {
      request.mockResolvedValueOnce(new Response('', { status }));
      await expect(sendFcm('qa-device', message)).resolves.toBe('fail');
      expect(request).toHaveBeenCalledTimes(1);
    },
  );
  it('rejects OAuth responses without a token and defaults an omitted token lifetime', async () => {
    request.mockResolvedValueOnce(Response.json({}));
    await expect(sendFcm('qa-device', message)).resolves.toBe('fail');
    request.mockResolvedValueOnce(
      Response.json({ access_token: 'synthetic-token' }),
    );
    await expect(sendFcm('qa-device', message)).resolves.toBe('sent');
  });
  it.each([
    [404, ''],
    [410, ''],
    [400, 'UNREGISTERED'],
    [400, 'NOT_FOUND'],
  ])('drops an invalid device for %s %s', async (status, body) => {
    request
      .mockResolvedValueOnce(Response.json({ access_token: 'synthetic-token' }))
      .mockResolvedValueOnce(new Response(body, { status }));
    await expect(sendFcm('qa-device', message)).resolves.toBe('drop');
  });
  it('retains devices on temporary failures and contains network errors', async () => {
    request
      .mockResolvedValueOnce(Response.json({ access_token: 'synthetic-token' }))
      .mockResolvedValueOnce(new Response('provider detail', { status: 503 }));
    await expect(sendFcm('qa-device', message)).resolves.toBe('fail');
    request.mockRejectedValueOnce(Error('private provider failure'));
    await expect(sendFcm('qa-device', message)).resolves.toBe('fail');
  });
  it('contains invalid signing material without sending requests', async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      ...account,
      private_key: 'not a key',
    });
    await expect(sendFcm('qa-device', message)).resolves.toBe('fail');
    expect(request).not.toHaveBeenCalled();
  });
});
