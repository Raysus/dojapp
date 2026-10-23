import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { DemoReadOnlyGuard } from './demo-read-only.guard';
import { isDemoEmail } from './demo.catalog';

const ctx = (method: string, path: string, email?: string) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({ method, path, user: email ? { email } : undefined }),
    }),
  }) as unknown as ExecutionContext;

describe('DemoReadOnlyGuard', () => {
  const guard = new DemoReadOnlyGuard();

  it('lets demo accounts read', () => {
    expect(
      guard.canActivate(
        ctx('GET', '/dojos/1/fees', 'profesor@demo.dojirapp.cl'),
      ),
    ).toBe(true);
  });

  it('blocks demo writes', () => {
    expect(() =>
      guard.canActivate(
        ctx('POST', '/dojos/1/fees/plans', 'profesor@demo.dojirapp.cl'),
      ),
    ).toThrow(ForbiddenException);
    expect(() =>
      guard.canActivate(
        ctx('DELETE', '/students/1', 'alumno@demo.dojirapp.cl'),
      ),
    ).toThrow(ForbiddenException);
  });

  it('lets demo accounts log out', () => {
    expect(
      guard.canActivate(ctx('POST', '/auth/logout', 'alumno@demo.dojirapp.cl')),
    ).toBe(true);
  });

  it('leaves everyone else alone', () => {
    expect(
      guard.canActivate(ctx('POST', '/dojos/1/fees/plans', 'sensei@dojo.cl')),
    ).toBe(true);
    expect(guard.canActivate(ctx('POST', '/auth/login'))).toBe(true);
  });
});

describe('isDemoEmail', () => {
  it('matches only the demo domain', () => {
    expect(isDemoEmail('Alumno@Demo.Dojirapp.cl')).toBe(true);
    expect(isDemoEmail('alumno@dojirapp.cl')).toBe(false);
    expect(isDemoEmail('x@notdemo.dojirapp.cl')).toBe(false);
    expect(isDemoEmail(undefined)).toBe(false);
  });
});
