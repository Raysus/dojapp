import { Prisma } from '@prisma/client';
import { ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from './push.service';
import { sendFcm } from './push.fcm';
jest.mock('./push.fcm', () => ({ sendFcm: jest.fn() }));
describe('Push diagnostics privacy and actual provider results', () => {
  const db = {
    user: { findUnique: jest.fn() },
    pushDevice: { findMany: jest.fn(), delete: jest.fn() },
    pushDelivery: { create: jest.fn(), delete: jest.fn() },
    pushDiagnostic: {
      create: jest.fn(),
      update: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn<
        Promise<unknown[]>,
        [Prisma.PushDiagnosticFindManyArgs]
      >(),
      groupBy: jest.fn(),
    },
  };
  let service: PushService;
  beforeEach(() => {
    jest.resetAllMocks();
    service = new PushService(db as unknown as PrismaService);
    db.pushDevice.findMany.mockResolvedValue([
      {
        endpoint: 'native-device-fixture',
        kind: 'fcm',
        userId: 'owner',
        p256dh: '-',
        auth: '-',
      },
    ]);
    db.pushDevice.delete.mockResolvedValue({});
    db.pushDelivery.create.mockResolvedValue({});
    db.pushDelivery.delete.mockResolvedValue({});
    db.pushDiagnostic.create.mockResolvedValue({ id: 'attempt' });
    db.pushDiagnostic.update.mockResolvedValue({});
    db.pushDiagnostic.findMany.mockResolvedValue([]);
    db.pushDiagnostic.groupBy.mockResolvedValue([]);
  });
  it.each([
    ['sent', 'PROVIDER_ACCEPTED'],
    ['drop', 'EXPIRED_DEVICE'],
    ['fail', 'RETRYABLE_FAILURE'],
    ['skip', 'NOT_CONFIGURED'],
  ] as const)(
    'records %s without storing token, endpoint or payload',
    async (result, state) => {
      jest.mocked(sendFcm).mockResolvedValue(result);
      await service.notifySchoolAnnouncement(
        'owner',
        'announcement:private-id',
      );
      expect(db.pushDiagnostic.create).toHaveBeenCalledWith({
        data: {
          userId: 'owner',
          category: 'announcement',
          transport: 'fcm',
          state: 'PENDING',
        },
        select: { id: true },
      });
      expect(db.pushDiagnostic.update).toHaveBeenCalledWith({
        where: { id: 'attempt' },
        data: { state },
      });
      expect(JSON.stringify(db.pushDiagnostic.create.mock.calls)).not.toContain(
        'native-device-fixture',
      );
      expect(JSON.stringify(db.pushDiagnostic.create.mock.calls)).not.toContain(
        'private-id',
      );
      if (result === 'fail' || result === 'skip')
        expect(db.pushDelivery.delete).toHaveBeenCalled();
    },
  );
  it('checks the current ADMIN role before exposing other accounts', async () => {
    db.user.findUnique.mockResolvedValue({ role: 'STUDENT' });
    await expect(service.diagnostics('owner', 'all')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(db.pushDiagnostic.findMany).not.toHaveBeenCalled();
  });
  it('limits personal history to its owner and explains acceptance rather than receipt', async () => {
    const result = await service.diagnostics('owner', 'mine');
    expect(result.meaning).toContain('no confirma');
    const query = db.pushDiagnostic.findMany.mock.calls[0][0];
    expect(query.where).toMatchObject({ userId: 'owner' });
    expect(query.take).toBe(51);
    expect(query.select).not.toHaveProperty('endpoint');
    expect(query.select).not.toHaveProperty('body');
  });
  it('rejects cross-account cursors before reading a page', async () => {
    db.pushDiagnostic.findFirst.mockResolvedValue(null);
    await expect(
      service.diagnostics('owner', 'mine', 'other-id'),
    ).rejects.toThrow('Página');
    expect(db.pushDiagnostic.findMany).not.toHaveBeenCalled();
  });
  it('does not turn optional diagnostic storage failure into duplicate or failed delivery', async () => {
    db.pushDiagnostic.create.mockRejectedValue(Error('storage fixture'));
    jest.mocked(sendFcm).mockResolvedValue('sent');
    await expect(
      service.notifySchoolAnnouncement('owner', 'announcement:notice'),
    ).resolves.toBe(true);
    expect(db.pushDelivery.delete).not.toHaveBeenCalled();
  });
});
