import { PushService } from './push.service';
import { PrismaService } from '../prisma/prisma.service';
import { makeupNotice } from './push.rules';

describe('durable makeup notices', () => {
  const date = new Date('2026-10-20');
  const event = {
    id: 'event',
    noticeId: 'notice',
    state: 'CONFIRMED',
    version: 2,
    makeupDate: date,
    makeupSlotId: 'slot',
    attempts: 0,
  };
  function makePrisma() {
    return {
      makeupNotification: {
        findMany: jest.fn().mockResolvedValue([event]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn(),
      },
      absenceNotice: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'notice',
          makeupNoticeVersion: 2,
          studentId: 'child',
          dojoId: 'dojo',
          makeupStatus: 'CONFIRMED',
          makeupDate: date,
          makeupSlotId: 'slot',
          dojo: { name: 'Escuela' },
          student: { name: 'Ana' },
        }),
      },
      dojoMembership: {
        findUnique: jest.fn().mockResolvedValue({ role: 'STUDENT' }),
      },
      classException: { findMany: jest.fn().mockResolvedValue([]) },
      classVacation: { findMany: jest.fn().mockResolvedValue([]) },
      studentContinuityRecord: { findMany: jest.fn().mockResolvedValue([]) },
      classSlot: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ name: 'Infantil', startTime: '18:00' }),
      },
      guardianLink: {
        findMany: jest.fn().mockResolvedValue([{ guardianId: 'parent' }]),
      },
      pushPreference: { findMany: jest.fn().mockResolvedValue([]) },
      pushDevice: {
        findMany: jest.fn().mockResolvedValue([
          { userId: 'child', endpoint: 'child-device' },
          { userId: 'parent', endpoint: 'parent-device' },
        ]),
      },
    };
  }
  let prisma: ReturnType<typeof makePrisma>;
  let service: PushService;
  let deliver: jest.SpyInstance;
  beforeEach(() => {
    prisma = makePrisma();
    service = new PushService(prisma as unknown as PrismaService);
    jest
      .spyOn(
        service as unknown as { ensureKeys: PushService['ensureKeys'] },
        'ensureKeys',
      )
      .mockResolvedValue(true);
    deliver = jest
      .spyOn(
        service as unknown as { deliver: PushService['deliver'] },
        'deliver',
      )
      .mockResolvedValue(true);
  });
  it('addresses only the student and current linked guardians, without absence reasons', async () => {
    await service.runMakeupNotifications();
    expect(deliver).toHaveBeenCalledTimes(2);
    expect(deliver).toHaveBeenCalledWith(
      'parent',
      'makeup:event:parent',
      {
        title: 'Recuperación confirmada',
        body: 'Ana · Escuela · 2026-10-20 · Infantil · 18:00',
        url: '/avisos',
      },
      [{ userId: 'parent', endpoint: 'parent-device' }],
    );
    expect(prisma.guardianLink.findMany).toHaveBeenCalledWith({
      where: { studentId: 'child', dojoId: 'dojo' },
      select: { guardianId: true },
    });
    expect(prisma.makeupNotification.update).toHaveBeenCalled();
  });
  it('honors the existing class notification preference', async () => {
    prisma.pushPreference.findMany.mockResolvedValue([
      { userId: 'child', classOn: false },
      { userId: 'parent', classOn: false },
    ]);
    await service.runMakeupNotifications();
    expect(deliver).not.toHaveBeenCalled();
    expect(prisma.makeupNotification.update).toHaveBeenCalled();
  });
  it('skips an old confirmation even if a later reapproval has the same class and state', async () => {
    const notice = (await prisma.absenceNotice.findUnique()) as {
      makeupStatus: string;
      makeupNoticeVersion: number;
      [key: string]: unknown;
    };
    prisma.absenceNotice.findUnique.mockResolvedValue({
      ...notice,
      makeupNoticeVersion: 4,
    });
    await service.runMakeupNotifications();
    expect(deliver).not.toHaveBeenCalled();
    expect(prisma.makeupNotification.update).toHaveBeenCalled();
  });
  it('does not expose data after school membership was removed', async () => {
    prisma.dojoMembership.findUnique.mockResolvedValue(null);
    await service.runMakeupNotifications();
    expect(deliver).not.toHaveBeenCalled();
  });
  it('keeps a failed delivery in the outbox for retry', async () => {
    deliver.mockResolvedValue(false);
    await service.runMakeupNotifications();
    expect(prisma.makeupNotification.update).not.toHaveBeenCalled();
    expect(prisma.makeupNotification.updateMany).toHaveBeenCalledTimes(2);
  });
  it('does not send when another worker already leased the event', async () => {
    prisma.makeupNotification.updateMany.mockResolvedValue({ count: 0 });
    await service.runMakeupNotifications();
    expect(deliver).not.toHaveBeenCalled();
  });
  it('formats cancellation and waiting states with an authenticated destination', () => {
    expect(
      makeupNotice({
        state: 'CANCELLED',
        dojoName: 'D',
        date: '2026-10-20',
        className: 'C',
        time: '',
      }).title,
    ).toBe('Recuperación cancelada');
    expect(
      makeupNotice({
        state: 'WAITLISTED',
        dojoName: 'D',
        date: '2026-10-20',
        className: 'C',
        time: '',
      }).title,
    ).toBe('Recuperación en espera');
  });
});
