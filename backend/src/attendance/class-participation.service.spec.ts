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
    guardianLink: { findUnique: jest.fn() },
    consentRecord: { findMany: jest.fn() },
    classSlot: { findFirst: jest.fn(), findMany: jest.fn() },
    classException: { findMany: jest.fn() },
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
    db.$queryRaw.mockResolvedValue([{ id: 'member' }]);
    db.classSlot.findFirst.mockResolvedValue({ ...slot });
    db.classSlot.findMany.mockResolvedValue([{ ...slot }]);
    db.classException.findMany.mockResolvedValue([]);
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
});
