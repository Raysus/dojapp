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
        { userId: 'new', _count: { _all: 1 } },
        { userId: 'ok', _count: { _all: 5 } },
      ])
      .mockResolvedValueOnce([
        { userId: 'new', _min: { date: daysAgo(15) } },
        { userId: 'gone', _min: { date: daysAgo(300) } },
        { userId: 'ok', _min: { date: daysAgo(390) } },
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
      { id: 's1', weekday: 4, startTime: '19:30', name: 'Adultos' },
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
});
