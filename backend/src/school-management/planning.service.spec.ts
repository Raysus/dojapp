import { matching } from '../../test/matchers';
import { BadRequestException } from '@nestjs/common';
import { PlanningService } from './planning.service';

describe('PlanningService', () => {
  const authz = {
    assertInstructorInDojo: jest.fn(),
    assertProfessorInDojo: jest.fn(),
  };
  const records = [
    {
      userId: 'kid',
      date: new Date('2026-09-01T00:00:00Z'),
      slotId: 'slot',
      present: true,
    },
    {
      userId: 'kid',
      date: new Date('2026-09-15T00:00:00Z'),
      slotId: 'slot',
      present: false,
    },
    {
      userId: 'kid',
      date: new Date('2026-09-30T00:00:00Z'),
      slotId: 'slot',
      present: true,
    },
    {
      userId: 'kid',
      date: new Date('2026-10-01T00:00:00Z'),
      slotId: 'slot',
      present: true,
    },
  ];
  const prisma = {
    dojoMembership: { findMany: jest.fn() },
    attendance: { findMany: jest.fn() },
    absenceNotice: { findMany: jest.fn() },
    ledgerEntry: { findMany: jest.fn() },
  };
  const management = { budgets: jest.fn() };
  let service: PlanningService;
  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-10-22T15:00:00Z'));
    service = new PlanningService(
      prisma as never,
      authz as never,
      management as never,
    );
    prisma.dojoMembership.findMany.mockImplementation(
      ({ where }: { where: { role: string } }) =>
        where.role === 'PROFESSOR'
          ? [{ dojo: { id: 'dojo', name: 'Escuela' } }]
          : [{ userId: 'kid' }],
    );
    prisma.attendance.findMany.mockImplementation(
      ({ where }: { where: { date: { gte: Date; lte?: Date; lt: Date } } }) =>
        records.filter(
          (r) =>
            r.date >= where.date.gte &&
            (!where.date.lte || r.date <= where.date.lte) &&
            r.date < where.date.lt,
        ),
    );
    prisma.absenceNotice.findMany.mockResolvedValue([]);
    prisma.ledgerEntry.findMany.mockResolvedValue([]);
  });
  afterEach(() => jest.useRealTimers());

  it('includes the first and last attendance days, and excludes the next month', async () => {
    const result = await service.branches('teacher', '2026-09');
    expect(result).toMatchObject({
      month: '2026-09',
      present: 2,
      recorded: 3,
      attendance: 67,
    });
    expect(prisma.attendance.findMany).toHaveBeenCalledWith(
      matching.objectContaining({
        where: matching.objectContaining({
          date: {
            gte: new Date('2026-09-01T00:00:00Z'),
            lt: new Date('2026-10-01T00:00:00Z'),
          },
        }),
      }),
    );
  });
  it('keeps today and future attendance outside the historical comparison', async () => {
    await service.branches('teacher', '2026-10');
    expect(
      (
        (prisma.attendance.findMany.mock.calls as unknown[][])[0][0] as {
          where: { date: unknown };
        }
      ).where.date,
    ).toEqual({
      gte: new Date('2026-10-01T00:00:00Z'),
      lt: new Date('2026-10-22T00:00:00Z'),
    });
  });
  it('does not query other schools when the user owns none', async () => {
    prisma.dojoMembership.findMany.mockResolvedValue([]);
    expect(await service.branches('teacher', '2026-09')).toMatchObject({
      rows: [],
      uniqueStudents: 0,
    });
    expect(prisma.attendance.findMany).not.toHaveBeenCalled();
  });
  it('rejects invalid comparison months', async () => {
    await expect(service.branches('teacher', '2026-13')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.dojoMembership.findMany).not.toHaveBeenCalled();
  });
  it('projects the larger of budget and actual plus pending, without changing transactions', async () => {
    management.budgets.mockResolvedValue({
      items: [
        { kind: 'INCOME', planned: 10000, actual: 5000, pending: 8000 },
        { kind: 'EXPENSE', planned: 4000, actual: 1000, pending: 500 },
      ],
    });
    const result = await service.forecast('dojo', 'teacher', '2026-09');
    expect(result.rows).toHaveLength(6);
    expect(result.rows[0]).toMatchObject({
      month: '2026-09',
      income: 13000,
      expense: 4000,
      balance: 9000,
      pending: 8500,
    });
    expect(management.budgets).toHaveBeenLastCalledWith(
      'dojo',
      'teacher',
      '2027-02',
    );
  });
});
