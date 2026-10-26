import { describe, expect, it } from 'vitest';
import { qrLoginReturn } from './qrLoginReturn';
const token = 'a'.repeat(43),
  dojo = '10000000-0000-4000-8000-000000000001';
const qr = `/avisos#checkin=${token}&dojo=${dojo}`;
describe('restricted QR return after authentication', () => {
  it('preserves only the local QR fragment and normalizes its order', () => {
    expect(qrLoginReturn(qr)).toBe(qr);
    expect(qrLoginReturn(`/avisos#dojo=${dojo.toUpperCase()}&checkin=${token}`)).toBe(qr);
  });
  it.each([
    undefined,
    null,
    {},
    '/student',
    `/avisos#checkin=${token}&other=value`,
    `/avisos#checkin=${token}&checkin=${token}`,
    `https://evil.test${qr}`,
    `//evil.test${qr}`,
    `/avisos?next=evil#checkin=${token}&dojo=${dojo}`,
    `${qr}&next=https://evil.test`,
    `${qr}&checkin=${token}`,
    `${qr}&dojo=${dojo}`,
    `/avisos#checkin=${token}`,
    `/avisos#checkin=${'a'.repeat(42)}&dojo=${dojo}`,
    `/avisos#checkin=${'a'.repeat(42)}%2F&dojo=${dojo}`,
    `/avisos#checkin=${token}&dojo=bad`,
    `${qr}${'a'.repeat(257)}`,
  ])('rejects malformed or external return targets (%s)', (value) => {
    expect(qrLoginReturn(value)).toBeUndefined();
  });
});
