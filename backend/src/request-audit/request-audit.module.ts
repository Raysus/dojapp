import {
  CallHandler,
  ExecutionContext,
  Global,
  Injectable,
  Module,
  NestInterceptor,
  NestMiddleware,
  NestModule,
  MiddlewareConsumer,
  RequestMethod,
  ServiceUnavailableException,
} from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { defer, mergeMap } from 'rxjs';
import type { NextFunction, Request, Response } from 'express';
import { PrismaModule } from '../prisma/prisma.module';
import { RequestAuditService, auditReference } from './request-audit.service';
@Injectable()
export class RequestAuditInterceptor implements NestInterceptor {
  constructor(private audit: RequestAuditService) {}
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest<Request>(),
      res = ctx.switchToHttp().getResponse<Response>(),
      ref = auditReference(req);
    const write = !['GET', 'HEAD', 'OPTIONS'].includes(req.method),
      sensitiveRead =
        ref &&
        /\/(authorization|documents?|finance|payments|students|team|admin)(?:\/|$)/.test(
          ref.route,
        );
    if (!ref || (!write && !sensitiveRead)) return next.handle();
    return defer(async () => {
      try {
        return await this.audit.begin(ref);
      } catch {
        throw new ServiceUnavailableException(
          'No se pudo iniciar la auditoría. No se ejecutó la operación.',
        );
      }
    }).pipe(
      mergeMap((record) => {
        res.locals.requestAuditId = record.id;
        let done = false;
        const finish = (status: number) => {
          if (done) return;
          done = true;
          void this.audit
            .finish(record.id, status)
            .catch(() => this.audit.failed());
        };
        res.once('finish', () => finish(res.statusCode));
        res.once('close', () => {
          if (!res.writableFinished) finish(0);
        });
        return next.handle();
      }),
    );
  }
}
@Injectable()
export class RequestAuditMiddleware implements NestMiddleware {
  constructor(private audit: RequestAuditService) {}
  use(req: Request, res: Response, next: NextFunction) {
    res.once('finish', () => {
      if (res.statusCode !== 403) return;
      const ref = auditReference(req);
      if (ref)
        void this.audit
          .denied(ref, !res.locals.requestAuditId)
          .catch(() => this.audit.failed());
    });
    next();
  }
}
@Global()
@Module({
  imports: [PrismaModule],
  providers: [
    RequestAuditService,
    RequestAuditMiddleware,
    { provide: APP_INTERCEPTOR, useClass: RequestAuditInterceptor },
  ],
  exports: [RequestAuditService],
})
export class RequestAuditModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(RequestAuditMiddleware)
      .forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}
