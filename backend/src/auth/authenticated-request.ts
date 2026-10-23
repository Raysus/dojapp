import type { UserRole } from '@prisma/client';
import type { Request } from 'express';

/** Claims returned by JwtStrategy after validating an access token. */
export type AccessTokenPayload = {
  sub: string;
  email: string;
  role: UserRole;
  name?: string;
  type?: string;
};

/** Use only on routes protected by JwtAuthGuard. */
export type AuthenticatedRequest = Request & { user: AccessTokenPayload };
