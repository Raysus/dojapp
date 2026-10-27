import { resolveAction } from '../../test/resolve-action';
import { matching } from '../../test/matchers';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { ClassRequestsService } from './class-requests.service';

// Stateful delegates let retries observe review/cancellation and FIFO promotion.
describe('ClassRequestsService', () => {
  type Row = {
    id: string;
    dojoId: string;
    studentId: string;
    date: Date;
    slotId: string;
    student: { name: string };
    createdAt: Date;
    status?: string;
    makeupStatus?: string;
    makeupQueuedAt?: Date | null;
    makeupDate?: Date | null;
    makeupSlotId?: string | null;
    makeupNoticeVersion?: number;
    [key: string]: unknown;
  };
  type Where = Record<string, unknown> & {
    dojoId_studentId_date_slotId?: Record<string, unknown>;
  };
  type Query = {
    where: Where;
    data: Partial<Row>;
    distinct?: string[];
    orderBy?: unknown;
  };
  type Slot = {
    id: string;
    dojoId: string;
    name: string;
    weekday: number;
    capacity: number;
    rosterConfigured: boolean;
    studentIds: string[];
    archivedAt: Date | null;
  };
  type SlotQuery = {
    where: { dojoId: string; id?: { in?: string[] } | string };
  };
  let rows: Row[];
  let receipts: Record<string, unknown>[];
  let slot: Slot;
  const prisma = {
    guardianLink: { findUnique: jest.fn() },
    absenceNotice: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    classRequestSubmission: { findUnique: jest.fn(), create: jest.fn() },
    classException: { findMany: jest.fn(), findFirst: jest.fn() },
    studentContinuityRecord: { findMany: jest.fn() },
    classVacation: { findMany: jest.fn(), findFirst: jest.fn() },
    enrollmentRequest: {
      count: jest.fn(),
      findMany: jest.fn(),
      groupBy: jest.fn(),
    },
    classSlot: { findFirst: jest.fn(), findMany: jest.fn() },
    dojoMembership: { findMany: jest.fn() },
    makeupNotification: { create: jest.fn() },
    auditEvent: { create: jest.fn() },
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  const authz = {
    assertStudentInDojo: jest.fn(),
    assertInstructorInDojo: jest.fn(),
  };
  let service: ClassRequestsService;
  const matches = (row: Row, where: Where): boolean =>
    Object.entries(where).every(([key, value]) => {
      if (value && typeof value === 'object' && !(value instanceof Date)) {
        if ('in' in value && Array.isArray(value.in))
          return value.in.includes(row[key]);
        if ('not' in value) return row[key] !== value.not;
        if ('gte' in value) {
          const cell = row[key];
          return cell instanceof Date && value.gte instanceof Date
            ? cell >= value.gte
            : typeof cell === 'number' &&
                typeof value.gte === 'number' &&
                cell >= value.gte;
        }
      }
      return value instanceof Date
        ? (row[key] instanceof Date
            ? row[key].toISOString().slice(0, 10)
            : undefined) === value.toISOString().slice(0, 10)
        : row[key] === value;
    });
  const find = (where: Where) =>
    rows.find((row) =>
      matches(row, where.dojoId_studentId_date_slotId ?? where),
    );
  beforeEach(() => {
    jest.resetAllMocks();
    rows = [
      {
        id: 'n1',
        dojoId: 'd1',
        studentId: 's1',
        date: new Date('2099-10-19'),
        slotId: '',
        student: { name: 'Ana' },
        status: 'PENDING',
        makeupStatus: 'REQUESTED',
        makeupQueuedAt: null,
        makeupDate: new Date('2099-10-20'),
        makeupSlotId: 'slot',
        reviewNote: 'Conservar nota',
        createdAt: new Date('2099-01-01'),
      },
    ];
    receipts = [];
    prisma.enrollmentRequest.count.mockResolvedValue(0);
    prisma.enrollmentRequest.findMany.mockResolvedValue([]);
    prisma.enrollmentRequest.groupBy.mockResolvedValue([]);
    prisma.classException.findMany.mockResolvedValue([]);
    prisma.classVacation.findMany.mockResolvedValue([]);
    prisma.studentContinuityRecord.findMany.mockResolvedValue([]);
    prisma.classVacation.findFirst.mockResolvedValue(null);
    prisma.classException.findFirst.mockResolvedValue(null);
    slot = {
      id: 'slot',
      dojoId: 'd1',
      name: 'Infantil',
      weekday: 2,
      capacity: 2,
      rosterConfigured: true,
      studentIds: ['s2'],
      archivedAt: null,
    };
    prisma.$transaction.mockImplementation(
      (callback: (client: typeof prisma) => Promise<unknown>) =>
        callback(prisma),
    );
    prisma.classSlot.findMany.mockImplementation(({ where }: SlotQuery) =>
      resolveAction(() =>
        slot.dojoId === where.dojoId &&
        (typeof where.id !== 'object' ||
          !where.id.in ||
          where.id.in.includes(slot.id))
          ? [{ id: slot.id, name: slot.name }]
          : [],
      ),
    );
    prisma.classSlot.findFirst.mockImplementation(
      ({ where }: { where: { id: string; dojoId: string } }) =>
        resolveAction(() =>
          slot.id === where.id &&
          slot.dojoId === where.dojoId &&
          !slot.archivedAt
            ? slot
            : null,
        ),
    );
    prisma.dojoMembership.findMany.mockResolvedValue(
      ['s1', 's2', 's3', 's4'].map((userId) => ({ userId })),
    );
    prisma.absenceNotice.findUnique.mockImplementation(({ where }: Query) =>
      resolveAction(() => {
        const row = find(where);
        return row ? { ...row } : null;
      }),
    );
    prisma.absenceNotice.findUniqueOrThrow.mockImplementation(
      ({ where }: Query) =>
        resolveAction(() => {
          const row = find(where);
          if (!row) throw new Error('not found');
          return { ...row };
        }),
    );
    prisma.absenceNotice.findFirst.mockImplementation(({ where }: Query) =>
      resolveAction(() => {
        const row = find(where);
        return row ? { ...row } : null;
      }),
    );
    prisma.absenceNotice.findMany.mockImplementation(
      ({ where, distinct, orderBy }: Query) =>
        resolveAction(() => {
          let result = rows.filter((row) => matches(row, where));
          if (orderBy)
            result = result.sort(
              (a, b) =>
                (a.makeupQueuedAt?.getTime() ?? 0) -
                  (b.makeupQueuedAt?.getTime() ?? 0) ||
                a.id.localeCompare(b.id),
            );
          if (distinct)
            result = result.filter(
              (row, i, all) =>
                all.findIndex((other) =>
                  distinct.every(
                    (key: string) => String(other[key]) === String(row[key]),
                  ),
                ) === i,
            );
          return result.map((row) => ({ ...row }));
        }),
    );
    prisma.absenceNotice.update.mockImplementation(({ where, data }: Query) =>
      resolveAction(() => {
        const row = find(where)!;
        Object.assign(row, {
          ...data,
          ...(data.makeupNoticeVersion
            ? { makeupNoticeVersion: (row.makeupNoticeVersion ?? 0) + 1 }
            : {}),
        });
        return { ...row };
      }),
    );
    prisma.absenceNotice.updateMany.mockImplementation(
      ({ where, data }: Query) =>
        resolveAction(() => {
          const result = rows.filter((row) => matches(row, where));
          for (const row of result) Object.assign(row, data);
          return { count: result.length };
        }),
    );
    prisma.absenceNotice.create.mockImplementation(
      ({
        data,
      }: {
        data: Pick<Row, 'dojoId' | 'studentId' | 'date' | 'slotId'> &
          Partial<Row>;
      }) =>
        resolveAction(() => {
          const row = {
            id: `n${rows.length + 1}`,
            createdAt: new Date(),
            student: { name: 'Alumno' },
            ...data,
          };
          rows.push(row);
          return row;
        }),
    );
    prisma.classRequestSubmission.findUnique.mockImplementation(
      ({ where }: Query) =>
        resolveAction(
          () => receipts.find((row) => row.id === where.id) ?? null,
        ),
    );
    prisma.classRequestSubmission.create.mockImplementation(
      ({ data }: { data: Record<string, unknown> }) =>
        resolveAction(() => {
          receipts.push(data);
          return data;
        }),
    );
    service = new ClassRequestsService(
      prisma as unknown as PrismaService,
      authz as unknown as AuthorizationService,
    );
  });
  it('rejects unrelated guardians before reading student notices', async () => {
    await expect(service.mine('d1', 'stranger', 's1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.absenceNotice.findMany).not.toHaveBeenCalled();
    expect(prisma.guardianLink.findUnique).toHaveBeenCalledWith({
      where: {
        guardianId_studentId_dojoId: {
          dojoId: 'd1',
          guardianId: 'stranger',
          studentId: 's1',
        },
      },
    });
  });
  it('allows the linked guardian only in the requested dojo', async () => {
    prisma.guardianLink.findUnique.mockResolvedValue({ id: 'link' });
    await service.mine('d1', 'parent', 's1');
    expect(authz.assertStudentInDojo).toHaveBeenCalledWith('s1', 'd1');
    expect(prisma.absenceNotice.findMany).toHaveBeenCalledWith(
      matching.objectContaining({ where: { dojoId: 'd1', studentId: 's1' } }),
    );
  });
  it('rejects invalid calendar dates', async () => {
    await expect(
      service.create('d1', 's1', { date: '2099-02-30', reason: 'Viaje' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.absenceNotice.create).not.toHaveBeenCalled();
  });
  it('confirms a makeup under the session lock without marking attendance', async () => {
    const result = await service.review('d1', 'n1', 'prof', {
      status: 'JUSTIFIED',
    });
    expect(result).toMatchObject({
      status: 'JUSTIFIED',
      makeupStatus: 'CONFIRMED',
      reviewNote: 'Conservar nota',
    });
    expect(
      (
        (
          prisma.$queryRaw.mock.calls as unknown[][]
        )[1][0] as TemplateStringsArray
      ).join(''),
    ).toContain('ClassSlot');
    expect(
      (
        (
          prisma.$queryRaw.mock.calls as unknown[][]
        )[0][0] as TemplateStringsArray
      ).join(''),
    ).toContain('Dojo');
    expect(authz.assertInstructorInDojo).toHaveBeenCalledWith('prof', 'd1');
    expect(prisma.auditEvent.create).toHaveBeenCalledWith(
      matching.objectContaining({
        data: matching.objectContaining({
          actorId: 'prof',
          action: 'MAKEUP_PROMOTED',
        }),
      }),
    );
  });
  it('waitlists when assigned places fill the class', async () => {
    slot.capacity = 1;
    const result = await service.review('d1', 'n1', 'prof', {
      status: 'JUSTIFIED',
    });
    expect(result.makeupStatus).toBe('WAITLISTED');
  });
  it('rejects a second confirmed makeup for the same session', async () => {
    rows.push({
      ...rows[0],
      id: 'other',
      status: 'JUSTIFIED',
      makeupStatus: 'CONFIRMED',
    });
    await expect(
      service.review('d1', 'n1', 'prof', { status: 'JUSTIFIED' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.absenceNotice.update).not.toHaveBeenCalled();
  });
  it('cannot approve a family cancellation', async () => {
    rows[0].status = 'CANCELLED';
    await expect(
      service.review('d1', 'n1', 'prof', { status: 'JUSTIFIED' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
  it('releases a cancelled makeup only after checking the family link', async () => {
    await service.cancel('d1', 'n1', 's1');
    expect(rows[0]).toMatchObject({
      status: 'CANCELLED',
      makeupStatus: 'CANCELLED',
      makeupQueuedAt: null,
    });
  });
  it('allows a cancelled notice to be submitted again for review', async () => {
    rows[0].status = 'CANCELLED';
    await service.create('d1', 's1', {
      date: '2099-10-19',
      reason: 'Motivo corregido',
    });
    expect(rows[0]).toMatchObject({
      status: 'PENDING',
      reviewedById: null,
      makeupQueuedAt: null,
    });
  });
  it('retries a lost response without duplicating or reopening a cancelled notice', async () => {
    const input = {
      date: '2099-10-18',
      reason: 'Viaje',
      clientRequestId: 'request-uuid',
    };
    const first = await service.create('d1', 's1', input);
    await service.cancel('d1', first.id, 's1');
    const retry = await service.create('d1', 's1', input);
    expect(retry).toMatchObject({ id: first.id, status: 'CANCELLED' });
    expect(prisma.absenceNotice.create).toHaveBeenCalledTimes(1);
    expect(prisma.classRequestSubmission.create).toHaveBeenCalledTimes(1);
  });
  it('binds an idempotency receipt to its account and exact payload', async () => {
    const input = {
      date: '2099-10-18',
      reason: 'Viaje',
      clientRequestId: 'request-uuid',
    };
    await service.create('d1', 's1', input);
    await expect(
      service.create('d1', 's1', { ...input, reason: 'Otro motivo' }),
    ).rejects.toBeInstanceOf(ConflictException);
    prisma.guardianLink.findUnique.mockResolvedValue({ id: 'link' });
    await expect(
      service.create('d1', 'parent', { ...input, studentId: 's1' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
  it('revalidates membership on receipt replay', async () => {
    const input = {
      date: '2099-10-18',
      reason: 'Viaje',
      clientRequestId: 'request-uuid',
    };
    await service.create('d1', 's1', input);
    authz.assertStudentInDojo.mockRejectedValueOnce(new ForbiddenException());
    await expect(service.create('d1', 's1', input)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
  it('promotes earlier justified requests first, then promotes the next after cancellation', async () => {
    rows.push({
      ...rows[0],
      id: 'older',
      studentId: 's3',
      student: { name: 'Beto' },
      status: 'JUSTIFIED',
      makeupStatus: 'WAITLISTED',
      makeupQueuedAt: new Date('2026-01-01'),
    });
    await service.review('d1', 'n1', 'prof', { status: 'JUSTIFIED' });
    expect(rows.find((row) => row.id === 'older')!.makeupStatus).toBe(
      'CONFIRMED',
    );
    expect(rows[0].makeupStatus).toBe('WAITLISTED');
    await service.cancel('d1', 'older', 's3');
    expect(rows[0].makeupStatus).toBe('CONFIRMED');
  });
  it('does not promote pending, rejected or inactive students', async () => {
    rows.push(
      {
        ...rows[0],
        id: 'pending',
        studentId: 's3',
        status: 'PENDING',
        makeupStatus: 'WAITLISTED',
      },
      {
        ...rows[0],
        id: 'inactive',
        studentId: 'removed',
        status: 'JUSTIFIED',
        makeupStatus: 'WAITLISTED',
      },
    );
    await service.cancel('d1', 'n1', 's1');
    expect(rows.filter((row) => row.makeupStatus === 'CONFIRMED')).toHaveLength(
      0,
    );
  });
});
