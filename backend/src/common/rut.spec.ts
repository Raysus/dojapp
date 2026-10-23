import { formatRut, normalizeRut } from './rut';

describe('rut', () => {
  it('normalizes valid RUTs written in any common way', () => {
    expect(normalizeRut('18.194.675-k')).toBe('18194675-K');
    expect(normalizeRut('18194675K')).toBe('18194675-K');
    expect(normalizeRut(' 11.111.111-1 ')).toBe('11111111-1');
    expect(normalizeRut('7.000.008-3')).toBe('7000008-3');
  });

  it('rejects a wrong check digit or format', () => {
    expect(normalizeRut('18.194.675-1')).toBeNull();
    expect(normalizeRut('123')).toBeNull();
    expect(normalizeRut('abc')).toBeNull();
    expect(normalizeRut('')).toBeNull();
    expect(normalizeRut(undefined)).toBeNull();
  });

  it('formats with dots for display', () => {
    expect(formatRut('18194675-K')).toBe('18.194.675-K');
    expect(formatRut('7000008-3')).toBe('7.000.008-3');
  });
});
