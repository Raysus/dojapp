import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());
  function context(
    user: unknown,
    roles?: UserRole[],
    methodRoles?: UserRole[],
  ): ExecutionContext {
    const handler = () => undefined;
    class Target {}
    if (roles) Reflect.defineMetadata(ROLES_KEY, roles, Target);
    if (methodRoles) Reflect.defineMetadata(ROLES_KEY, methodRoles, handler);
    return {
      getHandler: () => handler,
      getClass: () => Target,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
  }
  it('permits routes without role restrictions', () => {
    expect(guard.canActivate(context(undefined))).toBe(true);
    expect(guard.canActivate(context(undefined, []))).toBe(true);
  });
  it('requires an actor and a role when restrictions exist', () => {
    expect(() =>
      guard.canActivate(context(undefined, [UserRole.ADMIN])),
    ).toThrow(UnauthorizedException);
    expect(() =>
      guard.canActivate(context({ sub: 'actor' }, [UserRole.ADMIN])),
    ).toThrow(UnauthorizedException);
  });
  it('rejects a role outside the permitted list', () => {
    expect(() =>
      guard.canActivate(context({ role: UserRole.STUDENT }, [UserRole.ADMIN])),
    ).toThrow(ForbiddenException);
  });
  it('accepts an allowed role', () => {
    expect(
      guard.canActivate(context({ role: UserRole.ADMIN }, [UserRole.ADMIN])),
    ).toBe(true);
  });
  it('uses method restrictions ahead of class restrictions', () => {
    expect(
      guard.canActivate(
        context(
          { role: UserRole.PROFESSOR },
          [UserRole.ADMIN],
          [UserRole.PROFESSOR],
        ),
      ),
    ).toBe(true);
  });
});
