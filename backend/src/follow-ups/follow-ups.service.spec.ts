import { matching } from '../../test/matchers';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { ScheduleService } from '../schedule/schedule.service';
import { FollowUpsService } from './follow-ups.service';

const now = new Date('2026-09-29T21:30:00.000Z');
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

describe('FollowUpsService', () => {
  let service: FollowUpsService;
  const prisma = {
    dojo: { findUnique: jest.fn() },
    dojoMembership: { findMany: jest.fn() },
    attendance: { groupBy: jest.fn() },
    studentProfile: { findMany: jest.fn() },
    studentFollowUp: { findMany: jest.fn(), create: jest.fn() },
    trialRequest: { findMany: jest.fn() },
    classException: { findMany: jest.fn() },
    studentContinuityRecord: { findMany: jest.fn() },
    classVacation: { findMany: jest.fn() },
  };
  const authz = {
    assertInstructorInDojo: jest.fn(),
    assertStudentInDojo: jest.fn(),
  };
  const schedule = { activeSlots: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FollowUpsService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthorizationService, useValue: authz },
        { provide: ScheduleService, useValue: schedule },
      ],
    }).compile();
    service = module.get(FollowUpsService);
    prisma.classException.findMany.mockResolvedValue([]);
    prisma.classVacation.findMany.mockResolvedValue([]);
    prisma.studentContinuityRecord.findMany.mockResolvedValue([]);
  });

  it('splits beginners and inactive students with a phone to write to', async () => {
    prisma.dojo.findUnique.mockResolvedValue({ name: 'Shodan' });
    prisma.dojoMembership.findMany.mockResolvedValue([
      {
        userId: 'new',
        createdAt: daysAgo(20),
        user: { name: 'Nueva', phone: null },
      },
      {
        userId: 'gone',
        createdAt: daysAgo(400),
        user: { name: 'Ido', phone: '+56911112222' },
      },
      {
        userId: 'ok',
        createdAt: daysAgo(400),
        user: { name: 'Constante', phone: null },
      },
    ]);
    prisma.attendance.groupBy
      .mockResolvedValueOnce([
        { userId: 'new', _max: { date: daysAgo(10) } },
        { userId: 'gone', _max: { date: daysAgo(30) } },
        { userId: 'ok', _max: { date: daysAgo(1) } },
      ])
      .mockResolvedValueOnce([
        { userId: 'new', _min: { date: daysAgo(15) } },
        { userId: 'gone', _min: { date: daysAgo(300) } },
        { userId: 'ok', _min: { date: daysAgo(390) } },
      ])
      .mockResolvedValueOnce([
        { userId: 'new', _count: { _all: 1 } },
        { userId: 'ok', _count: { _all: 5 } },
      ]);
    prisma.studentProfile.findMany.mockResolvedValue([
      { userId: 'new', emergencyName: 'Papá', emergencyPhone: '+56933334444' },
    ]);
    prisma.studentFollowUp.findMany.mockResolvedValue([]);
    prisma.trialRequest.findMany.mockResolvedValue([
      {
        id: 't1',
        name: 'Rosa',
        email: 'rosa@x.cl',
        phone: '+56911110000',
        forChild: true,
        age: 8,
        slotLabel: 'Jueves 19:30',
        message: null,
        status: 'NEW',
        createdAt: daysAgo(1),
      },
    ]);
    schedule.activeSlots.mockResolvedValue([
      {
        id: 's1',
        dojoId: 'dojo-1',
        weekday: 4,
        startTime: '19:30',
        name: 'Adultos',
      },
    ]);

    const board = await service.list('dojo-1', 'prof-1', now);

    expect(board.hasAttendance).toBe(true);
    expect(board.nextClass).toEqual({
      name: 'Adultos',
      weekday: 4,
      startTime: '19:30',
      date: '2026-10-01',
    });
    expect(board.beginners.map((b) => b.userId)).toEqual(['new']);
    expect(board.beginners[0]).toMatchObject({
      atRisk: true,
      phone: '+56933334444',
      phoneIsEmergency: true,
      emergencyName: 'Papá',
    });
    expect(board.inactive.map((b) => b.userId)).toEqual(['gone']);
    expect(board.inactive[0]).toMatchObject({
      phone: '+56911112222',
      daysSincePresent: 30,
    });
    expect(board.trials).toEqual([
      matching.objectContaining({
        id: 't1',
        name: 'Rosa',
        forChild: true,
        status: 'NEW',
      }),
    ]);
  });

  async function oneStudent(lastPresentDaysAgo: number) {
    prisma.dojo.findUnique.mockResolvedValue({ name: 'Shodan' });
    prisma.dojoMembership.findMany.mockResolvedValue([
      {
        userId: 'u1',
        createdAt: daysAgo(400),
        user: { name: 'Ana', phone: null },
      },
    ]);
    prisma.attendance.groupBy
      .mockResolvedValueOnce([
        { userId: 'u1', _max: { date: daysAgo(lastPresentDaysAgo) } },
      ])
      .mockResolvedValueOnce([{ userId: 'u1', _min: { date: daysAgo(300) } }])
      .mockResolvedValueOnce([]);
    prisma.studentProfile.findMany.mockResolvedValue([]);
    prisma.studentFollowUp.findMany.mockResolvedValue([]);
    prisma.trialRequest.findMany.mockResolvedValue([]);
    schedule.activeSlots.mockResolvedValue([
      {
        id: 's1',
        dojoId: 'dojo-1',
        weekday: 4,
        startTime: '19:30',
        name: 'Adultos',
      },
    ]);
    return service.list('dojo-1', 'prof-1', now);
  }

  const vacation = {
    id: 'vacation-1',
    dojoId: 'dojo-1',
    startDate: new Date('2026-09-09'),
    endDate: new Date('2026-09-28'),
    cancelledFrom: null,
    note: 'Vacaciones',
    version: 'v1',
    createdAt: now,
    updatedAt: now,
  };

  it('does not flag a regular student for a vacation and extends attendance evidence', async () => {
    prisma.classVacation.findMany.mockResolvedValue([vacation]);
    const board = await oneStudent(21);
    expect(board.inactive).toEqual([]);
    expect(prisma.attendance.groupBy).toHaveBeenLastCalledWith(
      matching.objectContaining({
        where: {
          dojoId: 'dojo-1',
          present: true,
          date: { gte: new Date('2026-08-26'), lt: new Date('2026-09-29') },
        },
      }),
    );
  });

  it('retains pre-vacation inactivity and counts overlapping whole-school closures once', async () => {
    prisma.classVacation.findMany.mockResolvedValue([vacation]);
    prisma.classException.findMany.mockResolvedValue([
      {
        dojoId: 'dojo-1',
        date: new Date('2026-09-10'),
        slotId: '',
        status: 'CANCELLED',
      },
    ]);
    const board = await oneStudent(40);
    expect(board.inactive[0]).toMatchObject({
      daysSincePresent: 40,
      effectiveDaysSincePresent: 20,
    });
  });

  it('does not subtract the cancellation of an individual group from whole-school inactivity', async () => {
    prisma.classException.findMany.mockResolvedValue([
      {
        dojoId: 'dojo-1',
        date: new Date('2026-09-10'),
        slotId: 's1',
        status: 'CANCELLED',
      },
    ]);
    const board = await oneStudent(14);
    expect(board.inactive[0]).toMatchObject({ effectiveDaysSincePresent: 14 });
  });

  it('invites students to the next effective class instead of a suspended session', async () => {
    prisma.classException.findMany.mockResolvedValue([
      {
        dojoId: 'dojo-1',
        date: new Date('2026-10-01'),
        slotId: '',
        status: 'CANCELLED',
      },
    ]);
    const board = await oneStudent(1);
    expect(board.nextClass?.date).toBe('2026-10-08');
  });

  it('records who contacted the student', async () => {
    prisma.studentFollowUp.create.mockResolvedValue({
      id: 'f1',
      contactedAt: now,
      note: 'WhatsApp',
      contactedBy: { name: 'Sensei' },
    });

    const contact = await service.record('dojo-1', 'prof-1', {
      userId: 'gone',
      note: ' WhatsApp ',
    });

    expect(authz.assertStudentInDojo).toHaveBeenCalledWith('gone', 'dojo-1');
    expect(prisma.studentFollowUp.create).toHaveBeenCalledWith(
      matching.objectContaining({
        data: {
          dojoId: 'dojo-1',
          userId: 'gone',
          contactedById: 'prof-1',
          note: 'WhatsApp',
        },
      }),
    );
    expect(contact).toEqual({
      id: 'f1',
      at: now.toISOString(),
      by: 'Sensei',
      note: 'WhatsApp',
    });
  });

  it('extends only the affected student evidence window through an individual pause', async () => {
    prisma.studentContinuityRecord.findMany.mockResolvedValue([
      {
        studentId: 'u1',
        events: [
          {
            id: 'pause',
            kind: 'PAUSE',
            sequence: 1,
            startDate: new Date('2026-09-09'),
            endDate: new Date('2026-09-28'),
            cancelledFrom: null,
          },
        ],
      },
    ]);
    const board = await oneStudent(21);
    expect(board.inactive).toEqual([]);
    expect(prisma.attendance.groupBy).toHaveBeenLastCalledWith(
      matching.objectContaining({
        where: {
          dojoId: 'dojo-1',
          present: true,
          date: { gte: new Date('2026-08-26'), lt: new Date('2026-09-29') },
          OR: [{ userId: 'u1', date: { gte: new Date('2026-08-26') } }],
        },
      }),
    );
  });

  it('does not propose dropout follow-up for a student with a confirmed withdrawal', async () => {
    prisma.studentContinuityRecord.findMany.mockResolvedValue([
      {
        studentId: 'u1',
        events: [
          {
            id: 'left',
            kind: 'WITHDRAWAL',
            sequence: 1,
            startDate: new Date('2026-09-01'),
            endDate: null,
            cancelledFrom: null,
          },
        ],
      },
    ]);
    const board = await oneStudent(45);
    expect(board.inactive).toEqual([]);
    expect(board.beginners).toEqual([]);
  });
});
