import { sendFcm } from './push.fcm';

describe('FCM', () => {
  const previous = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

  afterEach(() => {
    if (previous === undefined)
      delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    else process.env.FIREBASE_SERVICE_ACCOUNT_JSON = previous;
  });

  it('skips the phone token when Firebase is not configured', async () => {
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    await expect(
      sendFcm('token', {
        title: 'Clase',
        body: 'Hoy',
        url: '/student#eventos',
      }),
    ).resolves.toBe('skip');
  });
});
