import { createHmac } from 'node:crypto';
import { isValidMercadoPagoSignature } from './mercadopago.signature';

function sign(secret: string, manifest: string) {
  return createHmac('sha256', secret).update(manifest).digest('hex');
}

describe('isValidMercadoPagoSignature', () => {
  const secret = 'webhook-secret';

  it('accepts a notification signed with the webhook secret', () => {
    const v1 = sign(secret, 'id:123456;request-id:req-1;ts:1742505638683;');
    expect(
      isValidMercadoPagoSignature({
        secret,
        signature: `ts=1742505638683,v1=${v1}`,
        requestId: 'req-1',
        dataId: '123456',
      }),
    ).toBe(true);
  });

  it('rejects a signature made with another secret', () => {
    const v1 = sign('other', 'id:123456;request-id:req-1;ts:1;');
    expect(
      isValidMercadoPagoSignature({
        secret,
        signature: `ts=1,v1=${v1}`,
        requestId: 'req-1',
        dataId: '123456',
      }),
    ).toBe(false);
  });

  it('rejects a missing or malformed header', () => {
    expect(
      isValidMercadoPagoSignature({
        secret,
        signature: undefined,
        requestId: 'r',
        dataId: '1',
      }),
    ).toBe(false);
    expect(
      isValidMercadoPagoSignature({
        secret,
        signature: 'ts=1',
        requestId: 'r',
        dataId: '1',
      }),
    ).toBe(false);
    expect(
      isValidMercadoPagoSignature({
        secret,
        signature: 'ts=1,v1=zz',
        requestId: 'r',
        dataId: '1',
      }),
    ).toBe(false);
  });

  it('leaves out the request id when the notification has none', () => {
    const v1 = sign(secret, 'id:abc;ts:9;');
    expect(
      isValidMercadoPagoSignature({
        secret,
        signature: `ts=9,v1=${v1}`,
        requestId: undefined,
        dataId: 'abc',
      }),
    ).toBe(true);
  });

  it('accepts ids signed either as received or lowercased', () => {
    const asReceived = sign(secret, 'id:ORD01AB;request-id:r;ts:5;');
    const lowered = sign(secret, 'id:ord01ab;request-id:r;ts:5;');
    for (const v1 of [asReceived, lowered]) {
      expect(
        isValidMercadoPagoSignature({
          secret,
          signature: `ts=5,v1=${v1}`,
          requestId: 'r',
          dataId: 'ORD01AB',
        }),
      ).toBe(true);
    }
  });
});
