import type { Request } from 'express';
import type { AccessTokenPayload } from '../../auth/authenticated-request';
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthorizationService } from '../authorization.service';
import { DOJO_ROLES_KEY } from '../decorators/dojo-roles.decorator';
import { DojoRole, UserRole } from '@prisma/client';

@Injectable()
export class DojoRoleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authz: AuthorizationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const roles =
      this.reflector.get<DojoRole[]>(DOJO_ROLES_KEY, context.getHandler()) ||
      [];

    const request = context.switchToHttp().getRequest<
      Request<Record<string, string>, unknown, { dojoId?: unknown }> & {
        user?: AccessTokenPayload;
      }
    >();

    if (request.user?.role === UserRole.ADMIN) {
      return true;
    }

    const userId = request.user?.sub;

    const dojoId =
      request.params?.dojoId ?? request.body?.dojoId ?? request.query?.dojoId;

    if (!userId) throw new UnauthorizedException('No autenticado');
    if (typeof dojoId !== 'string' || !dojoId)
      throw new ForbiddenException('Escuela no especificada');
    await this.authz.assertUserInDojo(userId, dojoId, roles);

    return true;
  }
}
