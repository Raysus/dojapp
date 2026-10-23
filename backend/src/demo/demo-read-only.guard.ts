import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DEMO_READ_ONLY_MESSAGE, isDemoEmail } from './demo.catalog';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const ALLOWED_WRITES = new Set(['/auth/logout', '/auth/refresh']);

/** Demo accounts can look at everything and change nothing. Runs after JwtAuthGuard. */
@Injectable()
export class DemoReadOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{
      method: string;
      path?: string;
      url?: string;
      user?: { email?: string };
    }>();
    if (READ_METHODS.has(req.method) || !isDemoEmail(req.user?.email))
      return true;
    const path = (req.path ?? req.url ?? '').split('?')[0];
    if (ALLOWED_WRITES.has(path)) return true;
    throw new ForbiddenException(DEMO_READ_ONLY_MESSAGE);
  }
}
