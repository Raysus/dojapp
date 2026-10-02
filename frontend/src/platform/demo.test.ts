import { describe, expect, it } from 'vitest';
import { homeForRole, isDemoBlock, isDemoEmail } from './demo';

describe('demo helpers', () => {
  it('recognizes the example school accounts', () => {
    expect(isDemoEmail('profesor@demo.dojirapp.cl')).toBe(true);
    expect(isDemoEmail('sensei@dojo.cl')).toBe(false);
    expect(isDemoEmail(undefined)).toBe(false);
  });

  it('tells the read-only answer apart from other 403s', () => {
    expect(
      isDemoBlock({ message: 'Esta es una escuela de ejemplo: puedes mirar todo, pero aquí no se guardan cambios.' }),
    ).toBe(true);
    expect(isDemoBlock({ message: 'No tienes permisos' })).toBe(false);
    expect(isDemoBlock(null)).toBe(false);
  });

  it('sends each role to its home', () => {
    expect(homeForRole('GUARDIAN')).toBe('/familia');
    expect(homeForRole('PROFESSOR')).toBe('/professor');
  });
});
