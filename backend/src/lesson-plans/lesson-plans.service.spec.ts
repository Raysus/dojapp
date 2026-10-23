import { NotFoundException } from '@nestjs/common';
import { LessonPlansService } from './lesson-plans.service';

describe('LessonPlansService', () => {
  const prisma = {
    lessonPlan: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    classPlanDay: {
      groupBy: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
    },
    classSlot: { findFirst: jest.fn() },
  };
  const authz = { assertInstructorInDojo: jest.fn() };
  const row = {
    id: 'p1',
    title: 'Kihon principiantes',
    focus: 'Niños',
    blocks: [
      { kind: 'WARMUP', minutes: 10, notes: '' },
      { kind: 'KIHON', minutes: 30, notes: 'Zenkutsu dachi' },
    ],
    updatedAt: new Date('2026-09-01T00:00:00Z'),
  };
  let service: LessonPlansService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new LessonPlansService(prisma as never, authz as never);
  });

  it('lists plans with their total and how often they were used', async () => {
    prisma.lessonPlan.findMany.mockResolvedValue([row]);
    prisma.classPlanDay.groupBy.mockResolvedValue([
      {
        planId: 'p1',
        _count: { _all: 3 },
        _max: { date: new Date('2026-09-20T00:00:00Z') },
      },
    ]);
    const [plan] = await service.list('d1', 'sensei');
    expect(plan).toMatchObject({
      totalMinutes: 40,
      timesUsed: 3,
      lastUsed: '2026-09-20',
    });
  });

  it('stores trimmed blocks', async () => {
    prisma.lessonPlan.create.mockResolvedValue(row);
    await service.create('d1', 'sensei', {
      title: ' Kihon principiantes ',
      blocks: [{ kind: 'KIHON', minutes: 30, notes: ' Zenkutsu dachi ' }],
    });
    expect(
      (
        (prisma.lessonPlan.create.mock.calls as unknown[][])[0][0] as {
          data: unknown;
        }
      ).data,
    ).toMatchObject({
      title: 'Kihon principiantes',
      focus: null,
      blocks: [{ kind: 'KIHON', minutes: 30, notes: 'Zenkutsu dachi' }],
      createdById: 'sensei',
    });
  });

  it('assigns a plan to a class and compares it with the class length', async () => {
    prisma.classSlot.findFirst.mockResolvedValue({
      id: 's1',
      startTime: '19:00',
      endTime: '20:30',
    });
    prisma.lessonPlan.findFirst.mockResolvedValue({ id: 'p1' });
    prisma.classPlanDay.findUnique.mockResolvedValue({ plan: row });
    prisma.classPlanDay.findMany.mockResolvedValue([
      {
        date: new Date('2026-09-22T00:00:00Z'),
        plan: { id: 'p0', title: 'Kata Heian' },
      },
    ]);

    const res = await service.setClassPlan('d1', 'sensei', {
      date: '2026-09-29',
      slotId: 's1',
      planId: 'p1',
    });

    expect(prisma.classPlanDay.upsert).toHaveBeenCalled();
    expect(res).toMatchObject({
      classMinutes: 90,
      plan: { id: 'p1', totalMinutes: 40 },
      history: [{ date: '2026-09-22', title: 'Kata Heian' }],
    });
  });

  it('clears the plan of a class', async () => {
    prisma.classPlanDay.findUnique.mockResolvedValue(null);
    prisma.classPlanDay.findMany.mockResolvedValue([]);
    const res = await service.setClassPlan('d1', 'sensei', {
      date: '2026-09-29',
      planId: null,
    });
    expect(prisma.classPlanDay.deleteMany).toHaveBeenCalled();
    expect(res.plan).toBeNull();
  });

  it('rejects plans or classes from another school', async () => {
    prisma.classSlot.findFirst.mockResolvedValue(null);
    await expect(
      service.setClassPlan('d1', 'sensei', {
        date: '2026-09-29',
        slotId: 'other',
        planId: 'p1',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    prisma.lessonPlan.findFirst.mockResolvedValue(null);
    await expect(
      service.setClassPlan('d1', 'sensei', {
        date: '2026-09-29',
        planId: 'foreign',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
