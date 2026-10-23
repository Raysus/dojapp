import { matching } from '../../test/matchers';
import { ErrorLogService } from './error-log.service';
import { cleanPath, fingerprint, scrub } from './error-log.util';

describe('error-log util', () => {
  it('scrubs emails, RUTs, tokens and secrets', () => {
    const text = scrub(
      'ana.p@mail.cl 12.345.678-5 eyJhbGciOi.eyJzdWIi.sig Bearer abc.def /x?token=123&ok=1 ' +
        'a'.repeat(40),
      500,
    );
    expect(text).toBe(
      '[correo] [rut] [token] Bearer [oculto] /x?token=[oculto]&ok=1 [hex]',
    );
  });

  it('cleans paths for grouping', () => {
    expect(
      cleanPath('/dojos/0b7a1c2e-1111-4222-8333-444455556666/students?q=ana'),
    ).toBe('/dojos/:id/students');
    expect(cleanPath('/fees/2026/10')).toBe('/fees/:n/:n');
  });

  it('groups the same error across ids and bundle hashes', () => {
    const a = fingerprint(
      'web',
      'Row 12 missing',
      'at x (https://dojirapp.cl/assets/index-AbC12345.js:1:200)',
    );
    const b = fingerprint(
      'web',
      'Row 7 missing',
      'at x (https://dojirapp.cl/assets/index-ZzZ98765.js:1:999)',
    );
    expect(a).toBe(b);
    expect(fingerprint('api', 'Row 7 missing', null)).not.toBe(a);
  });
});

describe('ErrorLogService', () => {
  let prisma: {
    appError: {
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      deleteMany: jest.Mock;
    };
  };
  let mail: { send: jest.Mock };
  let service: ErrorLogService;

  beforeEach(() => {
    prisma = {
      appError: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
        update: jest.fn().mockResolvedValue({}),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    mail = { send: jest.fn().mockResolvedValue(true) };
    service = new ErrorLogService(prisma as never, mail as never);
  });

  it('stores a new error scrubbed and alerts once', async () => {
    await service.record({
      source: 'web',
      message: 'Fallo para ana@x.cl',
      path: '/a?token=1',
    });
    expect(prisma.appError.create).toHaveBeenCalledWith({
      data: matching.objectContaining({
        source: 'web',
        message: 'Fallo para [correo]',
        path: '/a',
      }),
    });
    expect(mail.send).toHaveBeenCalledTimes(1);
  });

  it('counts repeats without alerting, and alerts again when a resolved error returns', async () => {
    prisma.appError.findUnique.mockResolvedValueOnce({
      id: 'e1',
      resolvedAt: null,
    });
    await service.record({ source: 'api', message: 'boom' });
    expect(prisma.appError.update).toHaveBeenCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({
          count: { increment: 1 },
          resolvedAt: null,
        }),
      }),
    );
    expect(mail.send).not.toHaveBeenCalled();

    prisma.appError.findUnique.mockResolvedValueOnce({
      id: 'e1',
      resolvedAt: new Date(),
    });
    await service.record({ source: 'api', message: 'boom' });
    expect(mail.send).toHaveBeenCalledTimes(1);
  });

  it('ignores browser noise and caps alert emails per hour', async () => {
    await service.record({
      source: 'web',
      message: 'ResizeObserver loop limit exceeded',
    });
    expect(prisma.appError.create).not.toHaveBeenCalled();

    for (let i = 0; i < 8; i++)
      await service.record({
        source: 'api',
        message: `distinct ${'x'.repeat(i)}`,
      });
    expect(prisma.appError.create).toHaveBeenCalledTimes(8);
    expect(mail.send).toHaveBeenCalledTimes(5);
  });

  it('never throws when the database fails', async () => {
    prisma.appError.findUnique.mockRejectedValue(new Error('db down'));
    await expect(
      service.record({ source: 'api', message: 'boom' }),
    ).resolves.toBeUndefined();
  });
});
