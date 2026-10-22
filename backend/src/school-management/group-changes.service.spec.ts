import { ConflictException, ForbiddenException } from '@nestjs/common';
import * as access from '../authorization/student-access';
import { GroupChangesService } from './group-changes.service';

describe('GroupChangesService', () => {
  const changedAt = new Date('2026-10-21T10:00:00Z');
  const request = {
    id: 'request',
    dojoId: 'dojo',
    studentId: 'kid',
    requestedById: 'adult',
    fromSlotId: 'source',
    toSlotId: 'target',
    status: 'PENDING',
    updatedAt: changedAt,
  };
  const input = {
    status: 'APPROVED',
    note: 'Cambio coordinado con la familia',
    expectedUpdatedAt: changedAt.toISOString(),
  };
  let source: any, target: any;
  const tx = {
    $queryRaw: jest.fn(),
    dojoMembership: { findUnique: jest.fn(), findMany: jest.fn() },
    user: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
    guardianLink: { findUnique: jest.fn() },
    classSlot: { findFirst: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    groupChangeRequest: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    absenceNotice: { findMany: jest.fn() },
    enrollmentRequest: { findMany: jest.fn() },
    auditEvent: { create: jest.fn() },
  };
  const prisma = { $transaction: jest.fn() };
  let service: GroupChangesService;
  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(access, 'assertParticipation').mockResolvedValue(undefined);
    jest.useFakeTimers().setSystemTime(new Date('2026-10-22T15:00:00Z'));
    source = {
      id: 'source',
      name: 'Inicial',
      weekday: 1,
      startTime: '17:00',
      endTime: null,
      rosterConfigured: true,
      studentIds: ['kid'],
      waitlistStudentIds: ['queued'],
      capacity: 2,
    };
    target = {
      id: 'target',
      name: 'Avanzado',
      weekday: 2,
      startTime: '18:00',
      endTime: null,
      rosterConfigured: true,
      studentIds: ['targetKid'],
      waitlistStudentIds: [],
      capacity: 2,
    };
    prisma.$transaction.mockImplementation((run) => run(tx));
    tx.$queryRaw.mockResolvedValue([]);
    tx.dojoMembership.findUnique.mockImplementation(({ where }) => ({
      role: where.userId_dojoId.userId === 'teacher' ? 'PROFESSOR' : 'STUDENT',
    }));
    tx.dojoMembership.findMany.mockResolvedValue(
      ['kid', 'targetKid', 'queued', 'makeupKid'].map((userId) => ({ userId })),
    );
    tx.user.findUnique.mockResolvedValue({
      birthDate: new Date('1980-01-01'),
      accessMode: 'INDEPENDENT',
    });
    tx.user.findUniqueOrThrow.mockResolvedValue({
      birthDate: new Date('1980-01-01'),
      accessMode: 'INDEPENDENT',
    });
    tx.guardianLink.findUnique.mockResolvedValue({ id: 'link' });
    tx.classSlot.findFirst.mockImplementation(({ where }) =>
      where.id === 'source' ? source : target,
    );
    tx.classSlot.findMany.mockImplementation(async () => [source, target]);
    tx.groupChangeRequest.findFirst.mockResolvedValue(request);
    tx.groupChangeRequest.findMany.mockResolvedValue([request]);
    tx.groupChangeRequest.count.mockResolvedValue(0);
    tx.absenceNotice.findMany.mockResolvedValue([]);
    tx.enrollmentRequest.findMany.mockResolvedValue([]);
    service = new GroupChangesService(prisma as never);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });
  it('preserves the target seat occupied by a reserved introductory class', async () => {
    tx.enrollmentRequest.findMany.mockResolvedValue([
      { trialDate: new Date('2026-10-27') },
    ]);
    await expect(
      service.review('dojo', 'teacher', 'request', input),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.classSlot.update).not.toHaveBeenCalled();
    expect(tx.groupChangeRequest.update).not.toHaveBeenCalled();
  });
  it('does not jump ahead of an existing target group waiting list', async () => {
    target.waitlistStudentIds = ['queued'];
    await expect(
      service.review('dojo', 'teacher', 'request', input),
    ).rejects.toThrow('lista de espera previa');
    expect(tx.classSlot.update).not.toHaveBeenCalled();
  });
  it('counts duplicate confirmed recoveries for one pupil only once', async () => {
    target.capacity = 3;
    tx.absenceNotice.findMany.mockImplementation(async ({ where }) =>
      where.makeupSlotId === 'target'
        ? [1, 2].map(() => ({
            studentId: 'makeupKid',
            makeupDate: new Date('2026-10-27'),
          }))
        : [],
    );
    await expect(
      service.review('dojo', 'teacher', 'request', input),
    ).resolves.toEqual({ ok: true });
    expect(tx.classSlot.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'target' },
        data: expect.objectContaining({ studentIds: ['targetKid', 'kid'] }),
      }),
    );
    expect(tx.classSlot.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'source' },
        data: expect.objectContaining({
          studentIds: ['queued'],
          waitlistStudentIds: [],
        }),
      }),
    );
  });
  it('keeps the source waiting list pending when a confirmed recovery still needs its seat', async () => {
    source.capacity = 1;
    tx.absenceNotice.findMany.mockImplementation(async ({ where }) =>
      where.makeupSlotId === 'source' && where.makeupStatus === 'CONFIRMED'
        ? [{ studentId: 'makeupKid', makeupDate: new Date('2026-10-26') }]
        : [],
    );
    await service.review('dojo', 'teacher', 'request', input);
    expect(tx.classSlot.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'source' },
        data: expect.objectContaining({
          studentIds: [],
          waitlistStudentIds: ['queued'],
        }),
      }),
    );
  });
  it('rejects stale reviews before changing a roster', async () => {
    await expect(
      service.review('dojo', 'teacher', 'request', {
        ...input,
        expectedUpdatedAt: '2026-10-20T00:00:00Z',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.classSlot.update).not.toHaveBeenCalled();
  });
  it('allows a minor to read their groups without exposing other pupils, but denies a self-service change', async () => {
    tx.user.findUnique.mockResolvedValue({
      birthDate: new Date('2016-01-01'),
      accessMode: 'SHARED',
    });
    tx.user.findUniqueOrThrow.mockResolvedValue({
      birthDate: new Date('2016-01-01'),
      accessMode: 'SHARED',
    });
    const result = await service.list('dojo', 'kid', 'kid');
    expect(result.canRequest).toBe(false);
    expect(result.slots[0]).not.toHaveProperty('studentIds');
    expect(result.slots[0]).not.toHaveProperty('waitlistStudentIds');
    await expect(
      service.request('dojo', 'kid', 'kid', {
        fromSlotId: 'source',
        toSlotId: 'target',
        reason: 'Solicitud de cambio',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.groupChangeRequest.create).not.toHaveBeenCalled();
  });
  it('revalidates the guardian relationship before approving a previously submitted request', async () => {
    tx.guardianLink.findUnique.mockResolvedValue(null);
    await expect(
      service.review('dojo', 'teacher', 'request', input),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.classSlot.update).not.toHaveBeenCalled();
  });
});
