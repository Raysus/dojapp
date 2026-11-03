import { ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import type { Request } from 'express';
import { auditReference, RequestAuditService } from './request-audit.service';
import { RequestAuditInterceptor } from './request-audit.module';
describe('HTTP audit boundary', () => {
  const req = {
    user: { sub: '11111111-1111-4111-8111-111111111111' },
    method: 'POST',
    route: { path: '/dojos/:dojoId/documents' },
    params: { dojoId: '22222222-2222-4222-8222-222222222222' },
    headers: { authorization: 'Bearer secret' },
    body: { password: 'secret' },
    originalUrl: '/bad?token=secret',
  };
  it('records only actor, declared route and valid school reference', () => {
    expect(auditReference(req as unknown as Request)).toEqual({
      actorId: req.user.sub,
      method: 'POST',
      route: '/dojos/:dojoId/documents',
      dojoId: req.params.dojoId,
    });
    expect(
      auditReference({ ...req, user: undefined } as unknown as Request),
    ).toBeNull();
    expect(
      auditReference({ ...req, route: undefined } as unknown as Request),
    ).toBeNull();
  });
  it('blocks execution before any mutation when journal initiation fails', async () => {
    const audit = {
      begin: jest.fn().mockRejectedValue(new Error('storage unavailable')),
    };
    const handler = { handle: jest.fn(() => of({ ok: true })) };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({}) }),
    };
    const interceptor = new RequestAuditInterceptor(
      audit as unknown as RequestAuditService,
    );
    await expect(
      lastValueFrom(
        interceptor.intercept(ctx as unknown as ExecutionContext, handler),
      ),
    ).rejects.toThrow(/No se ejecutó/);
    expect(handler.handle).not.toHaveBeenCalled();
  });
});
