import { matching } from '../../test/matchers';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DojoRole, UserRole } from '@prisma/client';
import { AuthorizationService } from '../authorization/authorization.service';
import { PrismaService } from '../prisma/prisma.service';
import { ScheduleService } from './schedule.service';

describe('ScheduleService', () => {
  let service: ScheduleService;
  const prisma = {
    classResourcePlan: { findMany: jest.fn() },
    $transaction: jest.fn(),
    $queryRaw: jest.fn(),
    absenceNotice: {
      groupBy: jest.fn(),
      count: jest.fn(),
      findMany: jest.fn(),
    },
    user: { findUnique: jest.fn() },
    dojoMembership: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
    },
    classException: { findMany: jest.fn(), findFirst: jest.fn() },
    studentContinuityRecord: { findMany: jest.fn() },
    classVacation: { findMany: jest.fn(), findFirst: jest.fn() },
    enrollmentRequest: {
      count: jest.fn(),
      findMany: jest.fn(),
      groupBy: jest.fn(),
    },
    classSlot: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };
  const authz = { assertDojoRole: jest.fn(), assertUserInDojo: jest.fn() };

  const slot = {
    id: 'slot-1',
    dojoId: 'dojo-1',
    weekday: 2,
    startTime: '19:00',
    endTime: '20:30',
    name: 'Adultos',
    studentIds: [],
    rosterConfigured: false,
    capacity: null,
    waitlistStudentIds: [],
    archivedAt: null,
    createdAt: new Date(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.classResourcePlan.findMany.mockResolvedValue([]);
    prisma.classException.findMany.mockResolvedValue([]);
    prisma.enrollmentRequest.count.mockResolvedValue(0);
    prisma.enrollmentRequest.findMany.mockResolvedValue([]);
    prisma.enrollmentRequest.groupBy.mockResolvedValue([]);
    prisma.classException.findMany.mockResolvedValue([]);
    prisma.classVacation.findMany.mockResolvedValue([]);
    prisma.studentContinuityRecord.findMany.mockResolvedValue([]);
    prisma.classVacation.findFirst.mockResolvedValue(null);
    prisma.classException.findFirst.mockResolvedValue(null);
    prisma.$transaction.mockImplementation(
      (callback: (client: typeof prisma) => Promise<unknown>) =>
        callback(prisma),
    );
    prisma.absenceNotice.findMany.mockResolvedValue([]);
    prisma.absenceNotice.groupBy.mockResolvedValue([]);
    prisma.absenceNotice.count.mockResolvedValue(0);
    prisma.user.findUnique.mockResolvedValue({ role: UserRole.PROFESSOR });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScheduleService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuthorizationService, useValue: authz },
      ],
    }).compile();
    service = module.get(ScheduleService);
  });

  it('creates a weekly class for staff', async () => {
    prisma.classSlot.create.mockResolvedValue(slot);

    const created = await service.create('dojo-1', 'prof-1', {
      weekday: 2,
      startTime: '19:00',
      endTime: '20:30',
      name: '  Adultos ',
    });

    expect(authz.assertDojoRole).toHaveBeenCalledWith('prof-1', 'dojo-1', [
      DojoRole.PROFESSOR,
      DojoRole.INSTRUCTOR,
    ]);
    expect(prisma.classSlot.create).toHaveBeenCalledWith({
      data: {
        dojoId: 'dojo-1',
        weekday: 2,
        startTime: '19:00',
        endTime: '20:30',
        name: 'Adultos',
        capacity: null,
        rosterConfigured: false,
      },
    });
    expect(created).toEqual({
      id: 'slot-1',
      dojoId: 'dojo-1',
      weekday: 2,
      startTime: '19:00',
      endTime: '20:30',
      name: 'Adultos',
      studentIds: [],
      rosterConfigured: false,
      capacity: null,
      waitlistStudentIds: [],
    });
  });

  it('deduplicates and validates students when configuring a class roster', async () => {
    prisma.dojoMembership.count.mockResolvedValue(2);
    prisma.classSlot.findFirst.mockResolvedValue(slot);
    prisma.classSlot.update.mockResolvedValue({
      ...slot,
      studentIds: ['student-1', 'student-2'],
      rosterConfigured: true,
    });

    const updated = await service.update('dojo-1', 'slot-1', 'prof-1', {
      studentIds: ['student-1', 'student-1', 'student-2'],
    });

    expect(prisma.dojoMembership.count).toHaveBeenCalledWith({
      where: {
        dojoId: 'dojo-1',
        role: DojoRole.STUDENT,
        userId: { in: ['student-1', 'student-2'] },
      },
    });
    expect(prisma.classSlot.update).toHaveBeenCalledWith({
      where: { id: 'slot-1' },
      data: {
        studentIds: ['student-1', 'student-2'],
        rosterConfigured: true,
        capacity: null,
        waitlistStudentIds: [],
      },
    });
    expect(updated.studentIds).toEqual(['student-1', 'student-2']);
  });

  it('rejects an end time before the start', async () => {
    await expect(
      service.create('dojo-1', 'prof-1', {
        weekday: 1,
        startTime: '19:00',
        endTime: '18:00',
        name: 'X',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('archives instead of deleting', async () => {
    prisma.classSlot.findFirst.mockResolvedValue({ id: 'slot-1' });
    prisma.classSlot.update.mockResolvedValue(slot);

    await service.archive('dojo-1', 'slot-1', 'prof-1');

    expect(prisma.classSlot.update).toHaveBeenCalledWith({
      where: { id: 'slot-1' },
      data: { archivedAt: matching.any(Date) },
    });
  });

  it('does not touch classes of another school', async () => {
    prisma.classSlot.findFirst.mockResolvedValue(null);
    await expect(
      service.update('dojo-1', 'slot-x', 'prof-1', { name: 'Y' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.classSlot.update).not.toHaveBeenCalled();
  });

  it('groups the student schedule by school with the next class', async () => {
    prisma.dojoMembership.findMany.mockResolvedValue([
      { dojo: { id: 'dojo-1', name: 'Dojo Central' } },
      { dojo: { id: 'dojo-2', name: 'Sin horario' } },
    ]);
    prisma.classSlot.findMany.mockResolvedValue([slot]);

    const blocks = await service.listMine('student-1');

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      dojoId: 'dojo-1',
      dojoName: 'Dojo Central',
      next: { slotId: 'slot-1' },
    });
    expect(blocks[0].slots[0].studentIds).toEqual([]);
  });

  it('does not expose a class roster to student members', async () => {
    prisma.dojoMembership.findFirst.mockResolvedValue({
      role: DojoRole.STUDENT,
    });
    prisma.classSlot.findMany.mockResolvedValue([
      {
        ...slot,
        studentIds: ['private'],
        waitlistStudentIds: ['private-wait'],
      },
    ]);

    const rows = await service.listForDojo('dojo-1', 'student-1');

    expect(rows[0].studentIds).toEqual([]);
    expect(rows[0].waitlistStudentIds).toEqual([]);
  });
  it('refuses a capacity reduction that would displace a confirmed makeup', async () => {
    prisma.classSlot.findFirst.mockResolvedValue({
      ...slot,
      rosterConfigured: true,
      studentIds: ['s1'],
    });
    prisma.dojoMembership.count.mockResolvedValue(1);
    prisma.absenceNotice.groupBy.mockResolvedValue([
      { makeupDate: new Date('2099-10-20'), _count: { _all: 1 } },
    ]);
    await expect(
      service.update('dojo-1', 'slot-1', 'prof-1', { capacity: 1 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.classSlot.update).not.toHaveBeenCalled();
  });
  it('protects confirmed makeups when archiving the target class', async () => {
    prisma.classSlot.findFirst.mockResolvedValue(slot);
    prisma.absenceNotice.count.mockResolvedValue(1);
    await expect(
      service.archive('dojo-1', 'slot-1', 'prof-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.classSlot.update).not.toHaveBeenCalled();
  });
});
