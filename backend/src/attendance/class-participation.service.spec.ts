import { ConflictException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ClassParticipationService } from './class-participation.service';
import {
  CONSENT_VERSION,
  REQUIRED_CONSENTS,
} from '../consents/consents.catalog';
describe('ClassParticipationService authorization and deadlines', () => {
  const slot = {
    id: 'slot',
    dojoId: 'dojo',
    weekday: 1,
    startTime: '18:00',
    endTime: '19:00',
    name: 'Clase',
    rosterConfigured: true,
    studentIds: ['student'],
    archivedAt: null,
  };
  const db = {
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
    dojoMembership: { findUnique: jest.fn() },
    guardianLink: { findUnique: jest.fn(), findMany: jest.fn() },
    consentRecord: { findMany: jest.fn() },
    classSlot: { findFirst: jest.fn(), findMany: jest.fn() },
    classException: { findMany: jest.fn() },
    studentContinuityRecord: { findMany: jest.fn() },
    classVacation: { findMany: jest.fn(), findFirst: jest.fn() },
    absenceNotice: { findFirst: jest.fn(), findMany: jest.fn() },
    classConfirmation: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
    classQrSession: {
      findUnique: jest.fn(),
      create: jest.fn<Promise<unknown>, [Prisma.ClassQrSessionCreateArgs]>(),
      updateMany: jest.fn(),
      deleteMany: jest.fn<
        Promise<{ count: number }>,
        [Prisma.ClassQrSessionDeleteManyArgs]
      >(),
    },
    classCheckin: { upsert: jest.fn(), findMany: jest.fn() },
  };
  let service: ClassParticipationService;
  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-26T19:00:00Z'));
    db.$transaction.mockImplementation(
      (fn: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
        fn(db as unknown as Prisma.TransactionClient),
    );
    db.classQrSession.deleteMany.mockResolvedValue({ count: 0 });
    db.$queryRaw.mockResolvedValue([{ id: 'member' }]);
    db.classSlot.findFirst.mockResolvedValue({ ...slot });
    db.classSlot.findMany.mockResolvedValue([{ ...slot }]);
    db.classException.findMany.mockResolvedValue([]);
    db.classVacation.findMany.mockResolvedValue([]);
    db.studentContinuityRecord.findMany.mockResolvedValue([]);
    db.classVacation.findFirst.mockResolvedValue(null);
    db.absenceNotice.findFirst.mockResolvedValue(null);
    db.absenceNotice.findMany.mockResolvedValue([]);
    db.dojoMembership.findUnique.mockImplementation(
      (q: { where: { userId_dojoId: { userId: string } } }) =>
        Promise.resolve(
          q.where.userId_dojoId.userId === 'staff'
            ? { role: 'PROFESSOR' }
            : {
                role: 'STUDENT',
                user: {
                  birthDate: new Date('1990-01-01'),
                  accessMode: 'INDEPENDENT',
                },
              },
        ),
    );
    db.guardianLink.findUnique.mockResolvedValue(null);
    db.guardianLink.findMany.mockResolvedValue([]);
    db.consentRecord.findMany.mockResolvedValue(
      REQUIRED_CONSENTS.map((kind) => ({
        userId: 'student',
        kind,
        version: CONSENT_VERSION,
        granted: true,
        source: 'SELF',
        signerName: null,
        signerIsGuardian: false,
        createdAt: new Date(),
      })),
    );
    db.classConfirmation.findUnique.mockResolvedValue(null);
    db.classConfirmation.findMany.mockResolvedValue([]);
    db.classConfirmation.upsert.mockResolvedValue({
      attending: true,
      version: 0,
    });
    db.classCheckin.upsert.mockResolvedValue({ id: 'arrival' });
    db.classCheckin.findMany.mockResolvedValue([]);
    service = new ClassParticipationService(db as unknown as PrismaService);
  });
  afterEach(() => jest.useRealTimers());
  const input = {
    date: '2026-10-26',
    slotId: 'slot',
    studentId: 'student',
    attending: true,
    expectedVersion: null,
  };
  it('saves intention without marking attendance or changing capacity', async () => {
    await expect(service.confirm('dojo', 'student', input)).resolves.toEqual({
      attending: true,
      version: 0,
    });
    expect(db.classConfirmation.upsert).toHaveBeenCalledTimes(1);
    expect(db.classCheckin.upsert).not.toHaveBeenCalled();
  });
  it('rejects the boundary and any later confirmation', async () => {
    jest.setSystemTime(new Date('2026-10-26T20:30:00Z'));
    await expect(
      service.confirm('dojo', 'student', input),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(db.classConfirmation.upsert).not.toHaveBeenCalled();
  });
  it('does not let an unrelated account act on another student', async () => {
    await expect(
      service.confirm('dojo', 'stranger', input),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('requires an adult guardian for a managed student', async () => {
    db.dojoMembership.findUnique.mockResolvedValue({
      role: 'STUDENT',
      user: { birthDate: new Date('2018-01-01'), accessMode: 'MANAGED' },
    });
    await expect(
      service.confirm('dojo', 'student', input),
    ).rejects.toBeInstanceOf(ForbiddenException);
    db.guardianLink.findUnique.mockResolvedValue({
      guardian: { birthDate: new Date('1990-01-01') },
    });
    await expect(
      service.confirm('dojo', 'guardian', input),
    ).resolves.toBeDefined();
  });
  it('rejects stale versions instead of overwriting another session', async () => {
    db.classConfirmation.findUnique.mockResolvedValue({ version: 1 });
    await expect(
      service.confirm('dojo', 'student', input),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('uses current calendar overrides for the deadline', async () => {
    db.classException.findMany.mockResolvedValue([
      {
        dojoId: 'dojo',
        slotId: 'slot',
        date: new Date('2026-10-26'),
        status: 'CHANGED',
        startTime: '16:00',
      },
    ]);
    jest.setSystemTime(new Date('2026-10-26T18:30:00Z'));
    await expect(
      service.confirm('dojo', 'student', input),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('rejects cancelled classes and missing consents', async () => {
    db.classException.findMany.mockResolvedValue([
      {
        dojoId: 'dojo',
        slotId: '',
        date: new Date('2026-10-26'),
        status: 'CANCELLED',
      },
    ]);
    await expect(service.confirm('dojo', 'student', input)).rejects.toThrow(
      'suspendida',
    );
    db.classException.findMany.mockResolvedValue([]);
    db.consentRecord.findMany.mockResolvedValue([]);
    await expect(
      service.confirm('dojo', 'student', input),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('requires assignment or a confirmed makeup and rejects justified absence', async () => {
    db.classSlot.findFirst.mockResolvedValue({ ...slot, studentIds: [] });
    await expect(
      service.confirm('dojo', 'student', input),
    ).rejects.toBeInstanceOf(ForbiddenException);
    db.classSlot.findFirst.mockResolvedValue({ ...slot });
    db.absenceNotice.findFirst.mockResolvedValue({ status: 'JUSTIFIED' });
    await expect(
      service.confirm('dojo', 'student', input),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('does not disclose a session summary to a student', async () => {
    await expect(
      service.staffSession('dojo', 'student', input),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.classCheckin.findMany).not.toHaveBeenCalled();
  });
  it('rotates a short-lived QR and persists only its hash', async () => {
    jest.setSystemTime(new Date('2026-10-26T20:45:00Z'));
    const result = await service.createQr('dojo', 'staff', input);
    expect(result.svg).toContain('<svg');
    expect(result.expiresAt.toISOString()).toBe('2026-10-26T20:47:00.000Z');
    expect(db.classQrSession.updateMany).toHaveBeenCalled();
    const query = db.classQrSession.create.mock.calls[0][0];
    expect(query.data.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(query.data).not.toHaveProperty('token');
  });
  it('QR expiry and instructor revocation are enforced before arrival registration', async () => {
    const qr = {
      id: 'qr',
      dojoId: 'dojo',
      slotId: 'slot',
      date: new Date('2026-10-26'),
      startTime: '18:00',
      createdById: 'stranger',
      expiresAt: new Date('2026-10-26T21:10:00Z'),
      revokedAt: null,
    };
    db.classQrSession.findUnique.mockResolvedValue(qr);
    jest.setSystemTime(new Date('2026-10-26T21:05:00Z'));
    await expect(
      service.checkin('student', { studentId: 'student', token: 'fixture' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    qr.expiresAt = new Date('2026-10-26T21:00:00Z');
    await expect(
      service.checkin('student', { studentId: 'student', token: 'fixture' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(db.classCheckin.upsert).not.toHaveBeenCalled();
  });
  it('accepts an eligible arrival idempotently for teacher review only', async () => {
    const qr = {
      id: 'qr',
      dojoId: 'dojo',
      slotId: 'slot',
      date: new Date('2026-10-26'),
      startTime: '18:00',
      createdById: 'staff',
      expiresAt: new Date('2026-10-26T21:10:00Z'),
      revokedAt: null,
    };
    db.classQrSession.findUnique.mockResolvedValue(qr);
    jest.setSystemTime(new Date('2026-10-26T21:05:00Z'));
    const result = await service.checkin('student', {
      studentId: 'student',
      token: 'fixture',
    });
    expect(result.received).toBe(true);
    expect(db.classCheckin.upsert).toHaveBeenCalledTimes(1);
    expect(db.classConfirmation.upsert).not.toHaveBeenCalled();
  });
  it('lists only the next fourteen local days and flags confirmations for a changed start time', async () => {
    db.classConfirmation.findMany.mockResolvedValue([
      {
        slotId: 'slot',
        date: new Date('2026-10-26'),
        startTime: '17:00',
        attending: true,
        version: 4,
      },
    ]);
    const result = await service.upcoming('dojo', 'student', 'student');
    expect(result.sessions.map((session) => session.date)).toEqual([
      '2026-10-26',
      '2026-11-02',
    ]);
    expect(result.sessions[0]).toMatchObject({
      open: true,
      confirmation: { attending: true, version: 4, stale: true },
    });
    expect(result.sessions[0].closesAt.toISOString()).toBe(
      '2026-10-26T20:30:00.000Z',
    );
  });
  it('includes an assigned recovery only on its confirmed date', async () => {
    db.classSlot.findMany.mockResolvedValue([{ ...slot, studentIds: [] }]);
    db.absenceNotice.findMany.mockResolvedValue([
      {
        date: new Date('2026-10-26'),
        slotId: 'slot',
        makeupDate: new Date('2026-11-02'),
        makeupSlotId: 'slot',
        makeupStatus: 'CONFIRMED',
      },
    ]);
    const result = await service.upcoming('dojo', 'student', 'student');
    expect(result.sessions.map((session) => session.date)).toEqual([
      '2026-11-02',
    ]);
  });
  it('keeps the original guardian confirmation as history when the class is justified', async () => {
    const date = new Date('2026-10-26');
    db.dojoMembership.findUnique.mockResolvedValue({
      role: 'STUDENT',
      user: { birthDate: new Date('2010-01-01'), accessMode: 'SHARED' },
    });
    db.absenceNotice.findMany.mockResolvedValue([{ date, slotId: '' }]);
    db.guardianLink.findMany.mockResolvedValue([{ guardianId: 'guardian' }]);
    db.classConfirmation.findMany.mockResolvedValue([
      {
        actorId: 'guardian',
        slotId: 'slot',
        date,
        startTime: '18:00',
        attending: true,
        version: 2,
      },
    ]);
    const result = await service.upcoming('dojo', 'student', 'student');
    expect(result.sessions[0]).toMatchObject({
      absenceJustified: true,
      open: false,
      confirmation: { byGuardian: true, attending: true, version: 2 },
    });
    expect(result.sessions[1].absenceJustified).toBe(false);
  });
  it('applies cancellations and changed schedules before presenting a deadline', async () => {
    db.classException.findMany.mockResolvedValue([
      {
        dojoId: 'dojo',
        slotId: 'slot',
        date: new Date('2026-10-26'),
        status: 'CHANGED',
        startTime: '19:00',
      },
      {
        dojoId: 'dojo',
        slotId: '',
        date: new Date('2026-11-02'),
        status: 'CANCELLED',
      },
    ]);
    const result = await service.upcoming('dojo', 'student', 'student');
    expect(result.sessions).toHaveLength(1);
    expect(result.sessions[0].startTime).toBe('19:00');
    expect(result.sessions[0].closesAt.toISOString()).toBe(
      '2026-10-26T21:30:00.000Z',
    );
  });
  it('lets managed students read upcoming classes while disabling confirmation actions', async () => {
    db.dojoMembership.findUnique.mockResolvedValue({
      role: 'STUDENT',
      user: { birthDate: new Date('2018-01-01'), accessMode: 'MANAGED' },
    });
    const result = await service.upcoming('dojo', 'student', 'student');
    expect(result.canAct).toBe(false);
    expect(result.sessions.every((session) => !session.open)).toBe(true);
  });
  it('omits malformed legacy time slots rather than inventing a deadline', async () => {
    db.classSlot.findMany.mockResolvedValue([{ ...slot, startTime: '25:00' }]);
    expect(
      (await service.upcoming('dojo', 'student', 'student')).sessions,
    ).toEqual([]);
  });
  it('staff review separates stale intentions from arrivals under the current schedule', async () => {
    db.classConfirmation.findMany.mockResolvedValue([
      {
        studentId: 'student',
        student: { name: 'Ana' },
        startTime: '17:00',
        attending: false,
      },
    ]);
    db.classCheckin.findMany.mockResolvedValue([
      {
        studentId: 'student',
        student: { name: 'Ana' },
        startTime: '18:00',
        createdAt: new Date(),
      },
      {
        studentId: 'old',
        student: { name: 'Anterior' },
        startTime: '17:00',
        createdAt: new Date(),
      },
    ]);
    expect(await service.staffSession('dojo', 'staff', input)).toMatchObject({
      confirmations: [
        { studentId: 'student', name: 'Ana', attending: false, stale: true },
      ],
      checkins: [{ studentId: 'student', name: 'Ana' }],
    });
  });
  it('rejects out-of-window QR requests, missing classes and changed QR schedules', async () => {
    await expect(
      service.createQr('dojo', 'staff', input),
    ).rejects.toBeInstanceOf(ConflictException);
    db.classSlot.findFirst.mockResolvedValueOnce(null);
    await expect(service.confirm('dojo', 'student', input)).rejects.toThrow(
      'no está programada',
    );
    db.classQrSession.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.checkin('student', { studentId: 'student', token: 'fixture' }),
    ).rejects.toThrow('no está disponible');
    db.classQrSession.findUnique.mockResolvedValue({
      id: 'qr',
      dojoId: 'dojo',
      date: new Date(input.date),
      slotId: 'slot',
      startTime: '17:00',
      createdById: 'staff',
      expiresAt: new Date('2026-10-26T21:10:00Z'),
      revokedAt: null,
    });
    jest.setSystemTime(new Date('2026-10-26T21:05:00Z'));
    await expect(
      service.checkin('student', { studentId: 'student', token: 'fixture' }),
    ).rejects.toThrow('clase cambió');
  });
  it('permits a confirmed makeup arrival and rejects confirmations outside the planning horizon', async () => {
    db.classSlot.findFirst.mockResolvedValue({ ...slot, studentIds: [] });
    db.absenceNotice.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ makeupStatus: 'CONFIRMED' });
    await expect(
      service.confirm('dojo', 'student', input),
    ).resolves.toBeDefined();
    db.classSlot.findFirst.mockResolvedValue({ ...slot });
    await expect(
      service.confirm('dojo', 'student', { ...input, date: '2026-11-16' }),
    ).rejects.toThrow('próximos 14 días');
  });
  it('purges QR secrets older than a day and stops its periodic cleanup on shutdown', () => {
    const original = process.env.JEST_WORKER_ID;
    service.onModuleInit();
    expect(db.classQrSession.deleteMany).not.toHaveBeenCalled();
    delete process.env.JEST_WORKER_ID;
    try {
      service.onModuleInit();
      expect(db.classQrSession.deleteMany).toHaveBeenCalledWith({
        where: { expiresAt: { lt: new Date(Date.now() - 86400000) } },
      });
      jest.advanceTimersByTime(86400000);
      expect(db.classQrSession.deleteMany).toHaveBeenCalledTimes(2);
    } finally {
      service.onModuleDestroy();
      process.env.JEST_WORKER_ID = original;
    }
    expect(jest.getTimerCount()).toBe(0);
  });

  it('does not accept an intention while the selected student is paused', async () => {
    db.studentContinuityRecord.findMany.mockResolvedValue([
      {
        studentId: 'student',
        events: [
          {
            id: 'pause',
            kind: 'PAUSE',
            sequence: 1,
            startDate: new Date('2026-10-26'),
            endDate: new Date('2026-11-02'),
            cancelledFrom: null,
          },
        ],
      },
    ]);
    await expect(
      service.confirm('dojo', 'student', input),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(db.classConfirmation.upsert).not.toHaveBeenCalled();
  });

  it('does not offer sessions during a pause or after a confirmed withdrawal', async () => {
    db.studentContinuityRecord.findMany.mockResolvedValue([
      {
        studentId: 'student',
        events: [
          {
            id: 'left',
            kind: 'WITHDRAWAL',
            sequence: 1,
            startDate: new Date('2026-10-26'),
            endDate: null,
            cancelledFrom: null,
          },
        ],
      },
    ]);
    expect(
      (await service.upcoming('dojo', 'student', 'student')).sessions,
    ).toEqual([]);
  });
});
