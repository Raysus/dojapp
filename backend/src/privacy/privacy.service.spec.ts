import { resolveAction } from '../../test/resolve-action';
import { matching } from '../../test/matchers';
import type { PrismaService } from '../prisma/prisma.service';
import { PrivacyService } from './privacy.service';
import { Logger } from '@nestjs/common';

describe('PrivacyService.purgeRetention', () => {
  it('deletes old leads, resolved ARCO, and expired tokens', async () => {
    const billingInquiry = {
      deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
    };
    const demoLead = { deleteMany: jest.fn().mockResolvedValue({ count: 5 }) };
    const privacyRequest = {
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    };
    const refreshToken = {
      deleteMany: jest.fn().mockResolvedValue({ count: 3 }),
    };
    const passwordToken = {
      deleteMany: jest.fn().mockResolvedValue({ count: 4 }),
    };
    const prisma = {
      enrollmentRequest: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      billingInquiry,
      demoLead,
      privacyRequest,
      refreshToken,
      passwordToken,
      $transaction: jest.fn((ops: Promise<unknown>[]) =>
        resolveAction(() => Promise.all(ops)),
      ),
    };

    const service = new PrivacyService(prisma as unknown as PrismaService);
    const result = await service.purgeRetention({
      leadMonths: 24,
      arcoResolvedMonths: 24,
    });

    expect(prisma.$transaction).toHaveBeenCalled();
    expect(billingInquiry.deleteMany).toHaveBeenCalled();
    expect(demoLead.deleteMany).toHaveBeenCalledWith({
      where: { lastVisitAt: { lt: matching.any(Date) } },
    });
    expect(privacyRequest.deleteMany).toHaveBeenCalled();
    expect(refreshToken.deleteMany).toHaveBeenCalled();
    expect(result.deleted).toEqual({
      billingInquiries: 2,
      demoLeads: 5,
      privacyRequestsResolved: 1,
      refreshTokens: 3,
      passwordTokens: 4,
      enrollments: 0,
    });
  });
});

describe('PrivacyService requests and retention boundaries', () => {
  const original = {
    mode: process.env.NODE_ENV,
    hours: process.env.PRIVACY_RETENTION_INTERVAL_HOURS,
  };
  const now = new Date('2026-10-24T12:00:00Z');
  function fixture() {
    const remove = () => ({
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    });
    const prisma = {
      billingInquiry: remove(),
      demoLead: remove(),
      refreshToken: remove(),
      passwordToken: remove(),
      enrollmentRequest: remove(),
      privacyRequest: {
        ...remove(),
        create: jest.fn().mockResolvedValue({ id: 'qa' }),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({ id: 'qa', status: 'RESOLVED' }),
      },
      $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
    };
    return {
      prisma,
      service: new PrivacyService(prisma as unknown as PrismaService),
    };
  }
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(now);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
    if (original.mode === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = original.mode;
    if (original.hours === undefined)
      delete process.env.PRIVACY_RETENTION_INTERVAL_HOURS;
    else process.env.PRIVACY_RETENTION_INTERVAL_HOURS = original.hours;
  });
  it('normalizes a request, returns only its receipt, lists newest requests and records resolution', async () => {
    const { prisma, service } = fixture();
    await service.createRequest({
      kind: 'acceso',
      name: ' QA ',
      email: ' QA@EXAMPLE.INVALID ',
      detail: ' details ',
    });
    expect(prisma.privacyRequest.create).toHaveBeenCalledWith({
      data: {
        kind: 'acceso',
        name: 'QA',
        email: 'qa@example.invalid',
        detail: 'details',
      },
      select: { id: true, createdAt: true },
    });
    await service.createRequest({
      kind: 'acceso',
      name: 'QA',
      email: 'qa@example.invalid',
    });
    expect(prisma.privacyRequest.create).toHaveBeenLastCalledWith({
      data: {
        kind: 'acceso',
        name: 'QA',
        email: 'qa@example.invalid',
        detail: null,
      },
      select: { id: true, createdAt: true },
    });
    await service.listRequests();
    expect(prisma.privacyRequest.findMany).toHaveBeenCalledWith({
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    await service.resolve('qa');
    expect(prisma.privacyRequest.update).toHaveBeenCalledWith({
      where: { id: 'qa' },
      data: { status: 'RESOLVED', resolvedAt: now },
    });
  });
  it('limits deletion to resolved privacy requests and expired/revoked tokens with exact cutoffs', async () => {
    const { prisma, service } = fixture();
    const result = await service.purgeRetention();
    const months24 = new Date(now.getTime() - 24 * 30 * 86400000),
      months12 = new Date(now.getTime() - 12 * 30 * 86400000),
      days7 = new Date(now.getTime() - 7 * 86400000);
    expect(prisma.privacyRequest.deleteMany).toHaveBeenCalledWith({
      where: {
        status: 'RESOLVED',
        OR: [
          { resolvedAt: { lt: months24 } },
          { resolvedAt: null, createdAt: { lt: months24 } },
        ],
      },
    });
    expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { expiresAt: { lt: now } },
          { revokedAt: { not: null, lt: months24 } },
        ],
      },
    });
    expect(prisma.passwordToken.deleteMany).toHaveBeenCalledWith({
      where: { OR: [{ expiresAt: { lt: days7 } }, { usedAt: { lt: days7 } }] },
    });
    expect(prisma.demoLead.deleteMany).toHaveBeenCalledWith({
      where: { lastVisitAt: { lt: months12 } },
    });
    expect(result.cutoffs.demoLeadsBefore).toBe(months12.toISOString());
    expect(result.deleted.privacyRequestsResolved).toBe(1);
  });
  it.each(['0', '-1', 'invalid'])(
    'does not schedule retention with interval %s',
    (hours) => {
      process.env.NODE_ENV = 'production';
      process.env.PRIVACY_RETENTION_INTERVAL_HOURS = hours;
      const { service } = fixture();
      service.onModuleInit();
      expect(jest.getTimerCount()).toBe(0);
      service.onModuleDestroy();
    },
  );
  it('does not schedule jobs in test mode', () => {
    process.env.NODE_ENV = 'test';
    const { service } = fixture();
    service.onModuleInit();
    expect(jest.getTimerCount()).toBe(0);
  });
  it('runs the initial and periodic purge and stops both timers on shutdown', async () => {
    process.env.NODE_ENV = 'production';
    process.env.PRIVACY_RETENTION_INTERVAL_HOURS = '1';
    const { service } = fixture();
    const purge = jest.spyOn(service, 'purgeRetention');
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    service.onModuleInit();
    await jest.advanceTimersByTimeAsync(5 * 60000);
    expect(purge).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(55 * 60000);
    expect(purge).toHaveBeenCalledTimes(2);
    service.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(2 * 3600000);
    expect(purge).toHaveBeenCalledTimes(2);
    expect(jest.getTimerCount()).toBe(0);
  });
  it('logs a failed purge without an unhandled rejection and uses the default weekly schedule', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.PRIVACY_RETENTION_INTERVAL_HOURS;
    const { service } = fixture();
    jest.spyOn(service, 'purgeRetention').mockRejectedValue(Error('offline'));
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    service.onModuleInit();
    await jest.advanceTimersByTimeAsync(5 * 60000);
    expect(warn).toHaveBeenCalledWith('Retention sweep failed: offline');
    service.onModuleDestroy();
  });
});
