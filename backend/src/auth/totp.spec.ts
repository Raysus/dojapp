import {
  base32Decode,
  base32Encode,
  hotp,
  otpauthUrl,
  verifyTotp,
} from './totp';

// RFC 6238 appendix B (SHA-1 seed), truncated to 6 digits.
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890', 'ascii'));

describe('totp', () => {
  it('round-trips base32', () => {
    const buf = Buffer.from('hola dojirapp 123');
    expect(base32Decode(base32Encode(buf)).equals(buf)).toBe(true);
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
  });

  it('matches the RFC 4226 HOTP vectors', () => {
    const secret = Buffer.from('12345678901234567890', 'ascii');
    expect(hotp(secret, 0)).toBe('755224');
    expect(hotp(secret, 9)).toBe('520489');
  });

  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1234567890, '005924'],
    [2000000000, '279037'],
  ])('matches the RFC 6238 vector at t=%i', (t, code) => {
    expect(verifyTotp(RFC_SECRET, code, t * 1000, 0)).toBe(Math.floor(t / 30));
  });

  it('tolerates one step of clock drift but not more', () => {
    const t = 1234567890 * 1000;
    expect(verifyTotp(RFC_SECRET, '005924', t + 30_000)).not.toBeNull();
    expect(verifyTotp(RFC_SECRET, '005924', t + 90_000)).toBeNull();
    expect(verifyTotp(RFC_SECRET, '12345', t)).toBeNull();
  });

  it('builds an otpauth URL authenticator apps understand', () => {
    const url = otpauthUrl('ABC', 'a@b.cl', 'Dojirapp');
    expect(url).toBe(
      'otpauth://totp/Dojirapp%3Aa%40b.cl?secret=ABC&issuer=Dojirapp&algorithm=SHA1&digits=6&period=30',
    );
  });
});
