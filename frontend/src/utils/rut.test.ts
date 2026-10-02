import { describe, expect, it } from 'vitest';
import { formatRut, normalizeRut } from './rut';

describe('rut', () => {
  it('accepts the usual ways of writing a RUT', () => {
    expect(normalizeRut('18.194.675-k')).toBe('18194675-K');
    expect(normalizeRut('18194675K')).toBe('18194675-K');
    expect(normalizeRut('7.000.008-3')).toBe('7000008-3');
  });

  it('rejects a wrong check digit or format', () => {
    expect(normalizeRut('18.194.675-1')).toBeNull();
    expect(normalizeRut('12')).toBeNull();
    expect(normalizeRut('')).toBeNull();
  });

  it('formats with dots', () => {
    expect(formatRut('18194675-K')).toBe('18.194.675-K');
  });
});
