import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  StudentContinuityEvent,
  StudentContinuityRecord,
} from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { assertReportAccess } from '../school-functions/function-access';
import { StudentContinuityDto } from './school-records.dto';
import { StudentContinuityService } from './student-continuity.service';
jest.mock('../school-functions/function-access', () => ({
  assertReportAccess: jest.fn(),
}));

describe('StudentContinuityService versioned history', () => {
  let record: StudentContinuityRecord | null;
  let events: StudentContinuityEvent[];
  let role: 'PROFESSOR' | 'INSTRUCTOR' | 'STUDENT';
  let enrolled: boolean;
  const db = {
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
    dojoMembership: { findUnique: jest.fn(), delete: jest.fn() },
    studentContinuityRecord: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    studentContinuityEvent: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    attendance: { findFirst: jest.fn() },
    auditEvent: { create: jest.fn() },
    ledgerEntry: { update: jest.fn() },
    consentRecord: { updateMany: jest.fn() },
  };
  const authz = { assertProfessorInDojo: jest.fn() };
  let service: StudentContinuityService;
  const body = (
    change: Partial<StudentContinuityDto> = {},
  ): StudentContinuityDto => ({
    kind: 'PAUSE',
    startDate: '2026-10-27',
    endDate: '2026-11-03',
    reason: '  Receso familiar acordado  ',
    expectedVersion: null,
    requestId: 'be75b18f-1568-48ef-aa29-6542750e35fb',
    ...change,
  });
  const append = (change: Partial<StudentContinuityDto> = {}) =>
    service.append('school', 'actor', 'student', body(change));
  const seed = (change: Partial<StudentContinuityEvent> = {}) => {
    record = {
      id: 'record',
      dojoId: 'school',
      studentId: 'student',
      version: 'v1',
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date(),
    };
    events = [
      {
        id: 'past',
        recordId: 'record',
        kind: 'PAUSE',
        sequence: 1,
        startDate: new Date('2026-10-20'),
        endDate: new Date('2026-11-03'),
        reason: 'Motivo privado',
        requestId: 'past-request',
        payloadHash: 'past-hash',
        cancelledFrom: null,
        createdById: 'actor',
        createdAt: new Date(),
        ...change,
      },
    ];
  };
  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-27T15:00:00Z'));
    record = null;
    events = [];
    role = 'PROFESSOR';
    enrolled = true;
    db.$transaction.mockImplementation(
      (fn: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
        fn(db as unknown as Prisma.TransactionClient),
    );
    db.$queryRaw.mockResolvedValue([{ id: 'school' }]);
    db.dojoMembership.findUnique.mockImplementation(
      (q: { where: { userId_dojoId: { userId: string; dojoId: string } } }) => {
        const key = q.where.userId_dojoId;
        return Promise.resolve(
          key.dojoId !== 'school'
            ? null
            : key.userId === 'actor'
              ? { role, createdAt: new Date('2026-01-01T15:00:00Z') }
              : enrolled
                ? {
                    role: 'STUDENT',
                    createdAt: new Date('2026-01-01T15:00:00Z'),
                  }
                : null,
        );
      },
    );
    db.studentContinuityRecord.findUnique.mockImplementation(() =>
      Promise.resolve(
        record ? { ...record, events: events.map((e) => ({ ...e })) } : null,
      ),
    );
    db.studentContinuityRecord.create.mockImplementation(
      (q: {
        data: Pick<StudentContinuityRecord, 'dojoId' | 'studentId' | 'version'>;
      }) => {
        record = {
          ...q.data,
          id: 'record',
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        return Promise.resolve(record);
      },
    );
    db.studentContinuityRecord.update.mockImplementation(
      (q: { data: { version: string } }) => {
        record = { ...record!, version: q.data.version };
        return Promise.resolve(record);
      },
    );
    db.studentContinuityEvent.findUnique.mockImplementation(
      (q: { where: { requestId: string } }) =>
        Promise.resolve(
          events.find((e) => e.requestId === q.where.requestId) ?? null,
        ),
    );
    db.studentContinuityEvent.findMany.mockImplementation(() =>
      Promise.resolve(events.map((e) => ({ ...e }))),
    );
    db.studentContinuityEvent.create.mockImplementation(
      (q: { data: StudentContinuityEvent }) => {
        const event = {
          ...q.data,
          id: 'event-' + (events.length + 1),
          cancelledFrom: null,
          createdAt: new Date(),
        };
        events.push(event);
        return Promise.resolve(event);
      },
    );
    db.studentContinuityEvent.update.mockImplementation(
      (q: { where: { id: string }; data: { cancelledFrom: Date } }) => {
        const event = events.find((e) => e.id === q.where.id)!;
        event.cancelledFrom = q.data.cancelledFrom;
        return Promise.resolve(event);
      },
    );
    db.studentContinuityEvent.updateMany.mockImplementation(
      (q: { data: { cancelledFrom: Date } }) => {
        events.forEach((e) => {
          if (
            e.kind === 'PAUSE' &&
            e.startDate <= q.data.cancelledFrom &&
            e.endDate &&
            e.endDate >= q.data.cancelledFrom
          )
            e.cancelledFrom = q.data.cancelledFrom;
        });
        return Promise.resolve({ count: 1 });
      },
    );
    db.attendance.findFirst.mockResolvedValue(null);
    service = new StudentContinuityService(
      db as unknown as PrismaService,
      authz as unknown as AuthorizationService,
    );
  });
  afterEach(() => jest.useRealTimers());

  it('denies non-owners before starting a transaction', async () => {
    authz.assertProfessorInDojo.mockRejectedValue(new ForbiddenException());
    await expect(append()).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it('rechecks current professor membership while holding the school lock', async () => {
    role = 'INSTRUCTOR';
    await expect(append()).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.$queryRaw).toHaveBeenCalledTimes(2);
    expect(db.studentContinuityEvent.create).not.toHaveBeenCalled();
  });
  it('requires a current student membership', async () => {
    enrolled = false;
    await expect(append()).rejects.toBeInstanceOf(NotFoundException);
  });
  it('records an attributed versioned pause and leaves finances, consents and membership intact', async () => {
    const result = await append();
    expect(result.state).toBe('PAUSED');
    expect(result.version).toMatch(/^[a-f0-9-]{36}$/);
    expect(result.events[0]).toMatchObject({
      sequence: 1,
      reason: 'Receso familiar acordado',
      startDate: '2026-10-27',
      endDate: '2026-11-03',
    });
    expect(events[0].createdById).toBe('actor');
    expect(events[0].payloadHash).toMatch(/^[a-f0-9]{64}$/);
    expect(db.auditEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: 'actor',
        dojoId: 'school',
        action: 'STUDENT_CONTINUITY_CHANGED',
      }) as unknown,
    });
    expect(db.ledgerEntry.update).not.toHaveBeenCalled();
    expect(db.consentRecord.updateMany).not.toHaveBeenCalled();
    expect(db.dojoMembership.delete).not.toHaveBeenCalled();
  });
  it('replays the same request once even with the original version', async () => {
    const first = await append();
    expect((await append()).version).toBe(first.version);
    expect(db.studentContinuityEvent.create).toHaveBeenCalledTimes(1);
    expect(db.auditEvent.create).toHaveBeenCalledTimes(1);
  });
  it('replays an exact retry after the pause start date has passed', async () => {
    const first = await append();
    jest.setSystemTime(new Date('2026-10-28T15:00:00Z'));
    expect((await append()).version).toBe(first.version);
    expect(db.studentContinuityEvent.create).toHaveBeenCalledTimes(1);
  });
  it('rejects a reused request identifier with changed payload', async () => {
    await append();
    await expect(append({ reason: 'Otro motivo' })).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(db.studentContinuityEvent.create).toHaveBeenCalledTimes(1);
  });
  it('rejects a stale version before applying a second write', async () => {
    await append();
    await expect(
      append({
        requestId: 'second',
        startDate: '2026-11-05',
        endDate: '2026-11-06',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(db.studentContinuityEvent.create).toHaveBeenCalledTimes(1);
  });
  it('rejects overlaps even with a current version', async () => {
    const first = await append();
    await expect(
      append({ expectedVersion: first.version, requestId: 'second' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('ends a pause with an explicit return and retains its original dates', async () => {
    seed();
    const result = await append({
      kind: 'RETURN',
      endDate: undefined,
      expectedVersion: 'v1',
    });
    expect(result.state).toBe('ACTIVE');
    expect(result.events).toHaveLength(2);
    expect(result.events[0]).toMatchObject({
      startDate: '2026-10-20',
      endDate: '2026-11-03',
      cancelledFrom: '2026-10-27',
    });
    expect(result.events[1]).toMatchObject({ kind: 'RETURN', sequence: 2 });
  });
  it('retains withdrawal and return events without removing membership', async () => {
    const withdrawn = await append({ kind: 'WITHDRAWAL', endDate: undefined });
    expect(withdrawn.state).toBe('WITHDRAWN');
    const result = await append({
      kind: 'RETURN',
      endDate: undefined,
      expectedVersion: withdrawn.version,
      requestId: 'return',
    });
    expect(result.state).toBe('ACTIVE');
    expect(result.events.map((e) => e.kind)).toEqual(['WITHDRAWAL', 'RETURN']);
    expect(db.dojoMembership.delete).not.toHaveBeenCalled();
  });
  it('requires a return before pausing a withdrawn student', async () => {
    seed({ kind: 'WITHDRAWAL', endDate: null });
    await expect(append({ expectedVersion: 'v1' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
  it('rejects a return for an already active student', async () => {
    await expect(
      append({ kind: 'RETURN', endDate: undefined }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
  it('withdraws a pause from today with a new version and retained historical dates', async () => {
    seed();
    const result = await service.withdrawPause(
      'school',
      'actor',
      'student',
      'past',
      { expectedVersion: 'v1' },
    );
    expect(result.state).toBe('ACTIVE');
    expect(result.version).not.toBe('v1');
    expect(result.events[0]).toMatchObject({
      startDate: '2026-10-20',
      cancelledFrom: '2026-10-27',
    });
    await expect(
      service.withdrawPause('school', 'actor', 'student', 'past', {
        expectedVersion: result.version,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('rejects cancellation using a stale version', async () => {
    seed();
    await expect(
      service.withdrawPause('school', 'actor', 'student', 'past', {
        expectedVersion: 'stale',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(events[0].cancelledFrom).toBeNull();
  });
  it('masks reasons for authorized read-only non-teaching users', async () => {
    seed();
    role = 'STUDENT';
    const result = await service.view('school', 'actor', 'student');
    expect(result.canManage).toBe(false);
    expect(result.events[0].reason).toBeNull();
    expect(assertReportAccess).toHaveBeenCalledTimes(2);
  });
  it('allows instructors to read reasons without write capabilities', async () => {
    seed();
    role = 'INSTRUCTOR';
    const result = await service.view('school', 'actor', 'student');
    expect(result.canManage).toBe(false);
    expect(result.events[0].reason).toBe('Motivo privado');
  });
  it('denies unauthorized reads before querying the student record', async () => {
    jest
      .mocked(assertReportAccess)
      .mockRejectedValueOnce(new ForbiddenException());
    await expect(
      service.view('school', 'actor', 'student'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.studentContinuityRecord.findUnique).not.toHaveBeenCalled();
  });
  it.each([
    { startDate: '2026-02-30' },
    { startDate: '2026-10-26' },
    { endDate: undefined },
    { endDate: '2026-10-26' },
    { endDate: '2028-01-01' },
    { reason: '  ' },
    {
      kind: 'WITHDRAWAL' as const,
      startDate: '2026-10-28',
      endDate: undefined,
    },
  ])('rejects invalid periods %j', async (change) => {
    await expect(append(change)).rejects.toBeInstanceOf(BadRequestException);
    expect(db.studentContinuityEvent.create).not.toHaveBeenCalled();
  });
  it('rejects a transition earlier than documented enrollment', async () => {
    await expect(
      append({
        kind: 'WITHDRAWAL',
        startDate: '2025-12-31',
        endDate: undefined,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
