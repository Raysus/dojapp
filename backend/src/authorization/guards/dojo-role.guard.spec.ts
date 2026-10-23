import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DojoRole, UserRole } from '@prisma/client';
import { AuthorizationService } from '../authorization.service';
import { DojoRoleGuard } from './dojo-role.guard';

describe('DojoRoleGuard request validation', () => {
  const assertUserInDojo = jest
    .fn<Promise<void>, [string, string, DojoRole[]]>()
    .mockResolvedValue(undefined);
  const reflector = { get: () => [DojoRole.PROFESSOR] };
  const guard = new DojoRoleGuard(
    reflector as unknown as Reflector,
    { assertUserInDojo } as unknown as AuthorizationService,
  );
  function context(request: unknown): ExecutionContext {
    return {
      getHandler: () => context,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  }
  beforeEach(() => assertUserInDojo.mockClear());
  it('rejects a request without an authenticated actor before querying memberships', async () => {
    await expect(
      guard.canActivate(context({ params: { dojoId: 'school' } })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(assertUserInDojo).not.toHaveBeenCalled();
  });
  it.each([undefined, '', ['school'], { id: 'school' }])(
    'rejects invalid dojoId %p',
    async (dojoId) => {
      await expect(
        guard.canActivate(
          context({ user: { sub: 'actor' }, query: { dojoId } }),
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(assertUserInDojo).not.toHaveBeenCalled();
    },
  );
  it('checks membership and required roles for a valid request', async () => {
    await expect(
      guard.canActivate(
        context({ user: { sub: 'actor' }, params: { dojoId: 'school' } }),
      ),
    ).resolves.toBe(true);
    expect(assertUserInDojo).toHaveBeenCalledWith('actor', 'school', [
      DojoRole.PROFESSOR,
    ]);
  });
  it('preserves administrator access', async () => {
    await expect(
      guard.canActivate(
        context({ user: { sub: 'admin', role: UserRole.ADMIN } }),
      ),
    ).resolves.toBe(true);
    expect(assertUserInDojo).not.toHaveBeenCalled();
  });
});
