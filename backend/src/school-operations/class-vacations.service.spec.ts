import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ClassVacation, Prisma } from '@prisma/client';
import { matching } from '../../test/matchers';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { ClassVacationsService } from './class-vacations.service';
import { SchoolOperationsService } from './school-operations.service';

describe('ClassVacationsService', () => {
  const originalVersion = '672c28e5-0bab-44a6-8640-a48ad05f6be1';
  const input = {
    startDate: '2026-12-20',
    endDate: '2027-01-10',
    note: '  Vacaciones de verano  ',
  };
  const db = {
    classResourcePlan: { findMany: jest.fn() },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
    classVacation: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    classException: {
      findMany: jest.fn(),
      upsert: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    auditEvent: { create: jest.fn() },
  };
  const authz = { assertInstructorInDojo: jest.fn() };
  const operations = { reader: jest.fn() };
  let row: ClassVacation;
  let service: ClassVacationsService;

  beforeEach(() => {
    jest.resetAllMocks();
    db.classResourcePlan.findMany.mockResolvedValue([]);
    db.classException.findMany.mockResolvedValue([]);
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-26T15:00:00Z'));
    row = {
      id: '53a93eb2-09a3-4c06-b7ae-3e02463b9307',
      dojoId: 'school',
      startDate: new Date(input.startDate),
      endDate: new Date(input.endDate),
      note: input.note.trim(),
      version: originalVersion,
      cancelledFrom: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    db.$transaction.mockImplementation(
      (fn: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
        fn(db as unknown as Prisma.TransactionClient),
    );
    db.classVacation.create.mockImplementation(
      ({ data }: { data: Partial<ClassVacation> }) =>
        Promise.resolve({ ...row, ...data }),
    );
    db.classVacation.findFirst.mockImplementation(
      ({ where }: { where: { id: string; dojoId: string } }) =>
        Promise.resolve(
          where.id === row.id && where.dojoId === row.dojoId
            ? { ...row }
            : null,
        ),
    );
    db.classVacation.findMany.mockResolvedValue([row]);
    db.classVacation.updateMany.mockImplementation(
      ({ data }: { data: Partial<ClassVacation> }) => {
        row = { ...row, ...data };
        return Promise.resolve({ count: 1 });
      },
    );
    db.classVacation.findUniqueOrThrow.mockImplementation(() =>
      Promise.resolve({ ...row }),
    );
    service = new ClassVacationsService(
      db as unknown as PrismaService,
      authz as unknown as AuthorizationService,
      operations as unknown as SchoolOperationsService,
    );
  });

  afterEach(() => jest.useRealTimers());

  it('lets current students and linked families read the same public school periods', async () => {
    operations.reader.mockResolvedValue({
      staff: false,
      students: ['student'],
    });
    await expect(service.list('school', 'guardian')).resolves.toEqual([
      {
        id: row.id,
        dojoId: row.dojoId,
        startDate: input.startDate,
        endDate: input.endDate,
        note: row.note,
        version: originalVersion,
        cancelledFrom: null,
      },
    ]);
    expect(operations.reader).toHaveBeenNthCalledWith(1, 'school', 'guardian');
    expect(operations.reader).toHaveBeenNthCalledWith(2, 'school', 'guardian');
    expect(authz.assertInstructorInDojo).not.toHaveBeenCalled();
    expect(db.classVacation.findMany).toHaveBeenCalledWith(
      matching.objectContaining({
        where: {
          dojoId: 'school',
          endDate: { gte: new Date('2026-10-26') },
          cancelledFrom: null,
        },
      }),
    );
  });

  it('does not disclose dates to an account outside the school', async () => {
    operations.reader.mockRejectedValue(new ForbiddenException());
    await expect(service.list('school', 'stranger')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(db.classVacation.findMany).not.toHaveBeenCalled();
  });

  it('creates one inclusive range without overwriting any manual exception', async () => {
    const saved = await service.create('school', 'teacher', input);
    expect(saved).toMatchObject({
      startDate: input.startDate,
      endDate: input.endDate,
      note: 'Vacaciones de verano',
      cancelledFrom: null,
    });
    expect(saved.version).not.toBe(originalVersion);
    expect(authz.assertInstructorInDojo).toHaveBeenCalledWith(
      'teacher',
      'school',
    );
    expect(db.$queryRaw).toHaveBeenCalledTimes(2);
    expect(db.auditEvent.create).toHaveBeenCalledWith({
      data: matching.objectContaining({
        actorId: 'teacher',
        dojoId: 'school',
        entity: 'CLASS_VACATION',
        action: 'VACATION_CREATED',
      }),
    });
    expect(db.classException.upsert).not.toHaveBeenCalled();
    expect(db.classException.updateMany).not.toHaveBeenCalled();
    expect(db.classException.deleteMany).not.toHaveBeenCalled();
  });

  it('accepts a one-day recess and the inclusive 366-day horizon', async () => {
    await expect(
      service.create('school', 'instructor', {
        ...input,
        startDate: '2027-10-27',
        endDate: '2027-10-27',
      }),
    ).resolves.toMatchObject({
      startDate: '2027-10-27',
      endDate: '2027-10-27',
    });
  });

  it.each([
    { startDate: '2026-10-25' },
    { startDate: '2026-02-31' },
    { startDate: '2026-13-01' },
    { startDate: '2026-1-01' },
    { endDate: 'invalid' },
    { endDate: '2026-12-19' },
    { endDate: '2027-10-28' },
    { startDate: '2027-10-28', endDate: '2027-10-28' },
    { note: '   ' },
    { note: 'x'.repeat(281) },
  ])(
    'rejects an invalid range or explanation %j before writing',
    async (change) => {
      await expect(
        service.create('school', 'teacher', { ...input, ...change }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(db.$transaction).not.toHaveBeenCalled();
      expect(db.classVacation.create).not.toHaveBeenCalled();
    },
  );

  it.each(['create', 'update', 'withdraw'] as const)(
    'requires staff membership for %s',
    async (action) => {
      authz.assertInstructorInDojo.mockRejectedValue(new ForbiddenException());
      const call =
        action === 'create'
          ? service.create('school', 'guardian', input)
          : action === 'update'
            ? service.update('school', 'guardian', row.id, {
                ...input,
                expectedVersion: originalVersion,
              })
            : service.withdraw('school', 'guardian', row.id, {
                expectedVersion: originalVersion,
              });
      await expect(call).rejects.toBeInstanceOf(ForbiddenException);
      expect(db.$transaction).not.toHaveBeenCalled();
    },
  );

  it('moves an upcoming range and changes the version', async () => {
    const saved = await service.update('school', 'instructor', row.id, {
      ...input,
      startDate: '2026-12-21',
      expectedVersion: originalVersion,
    });
    expect(saved.startDate).toBe('2026-12-21');
    expect(saved.version).not.toBe(originalVersion);
    expect(db.classVacation.updateMany).toHaveBeenCalledWith(
      matching.objectContaining({
        where: {
          id: row.id,
          dojoId: 'school',
          version: originalVersion,
          cancelledFrom: null,
        },
      }),
    );
  });

  it('allows an ongoing range to end today without rewriting its start', async () => {
    row.startDate = new Date('2026-10-01');
    const saved = await service.update('school', 'teacher', row.id, {
      ...input,
      startDate: '2026-10-01',
      endDate: '2026-10-26',
      expectedVersion: originalVersion,
    });
    expect(saved).toMatchObject({
      startDate: '2026-10-01',
      endDate: '2026-10-26',
    });
  });

  it('rejects moving the historical start of an ongoing period', async () => {
    row.startDate = new Date('2026-10-01');
    await expect(
      service.update('school', 'teacher', row.id, {
        ...input,
        startDate: '2026-10-02',
        expectedVersion: originalVersion,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.classVacation.updateMany).not.toHaveBeenCalled();
  });

  it('does not reopen a completed period', async () => {
    row.startDate = new Date('2026-10-01');
    row.endDate = new Date('2026-10-25');
    await expect(
      service.update('school', 'teacher', row.id, {
        ...input,
        expectedVersion: originalVersion,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each(['update', 'withdraw'] as const)(
    'rejects outdated versions for %s',
    async (action) => {
      const expectedVersion = 'b2c7685c-13a1-4f58-8296-8944e66443ff';
      const call =
        action === 'update'
          ? service.update('school', 'teacher', row.id, {
              ...input,
              expectedVersion,
            })
          : service.withdraw('school', 'teacher', row.id, { expectedVersion });
      await expect(call).rejects.toBeInstanceOf(ConflictException);
      expect(db.classVacation.updateMany).not.toHaveBeenCalled();
    },
  );

  it.each(['update', 'withdraw'] as const)(
    'scopes %s to the requested school',
    async (action) => {
      const call =
        action === 'update'
          ? service.update('other-school', 'teacher', row.id, {
              ...input,
              expectedVersion: originalVersion,
            })
          : service.withdraw('other-school', 'teacher', row.id, {
              expectedVersion: originalVersion,
            });
      await expect(call).rejects.toBeInstanceOf(NotFoundException);
      expect(db.classVacation.updateMany).not.toHaveBeenCalled();
    },
  );

  it('withdraws from today while retaining past coverage and both stored dates', async () => {
    row.startDate = new Date('2026-10-01');
    const saved = await service.withdraw('school', 'teacher', row.id, {
      expectedVersion: originalVersion,
    });
    expect(saved).toMatchObject({
      startDate: '2026-10-01',
      endDate: input.endDate,
      cancelledFrom: '2026-10-26',
    });
    expect(saved.version).not.toBe(originalVersion);
    expect(db.classException.updateMany).not.toHaveBeenCalled();
    await expect(
      service.withdraw('school', 'teacher', row.id, {
        expectedVersion: saved.version,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it.each(['update', 'withdraw'] as const)(
    'detects a lost conditional write for %s',
    async (action) => {
      db.classVacation.updateMany.mockResolvedValue({ count: 0 });
      const call =
        action === 'update'
          ? service.update('school', 'teacher', row.id, {
              ...input,
              expectedVersion: originalVersion,
            })
          : service.withdraw('school', 'teacher', row.id, {
              expectedVersion: originalVersion,
            });
      await expect(call).rejects.toBeInstanceOf(ConflictException);
      expect(db.auditEvent.create).not.toHaveBeenCalled();
    },
  );
});
