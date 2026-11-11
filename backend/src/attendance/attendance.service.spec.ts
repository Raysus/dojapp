import { resolveAction } from '../../test/resolve-action';
import { matching } from '../../test/matchers';
import { CONSENT_KINDS, CONSENT_VERSIONS } from '../consents/consents.catalog';
import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { AttendanceService } from './attendance.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from '../authorization/authorization.service';

describe('AttendanceService', () => {
  let service: AttendanceService;
  const authz = {
    assertInstructorInDojo: jest.fn(),
    assertStudentInDojo: jest.fn(),
  };
  const prisma = {
    $queryRaw: jest.fn(),
    consentRecord: { findMany: jest.fn() },
    absenceNotice: { findMany: jest.fn(), count: jest.fn() },
    user: { findUnique: jest.fn() },
    auditEvent: { create: jest.fn() },
    attendance: {
      upsert: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    dojoMembership: { findMany: jest.fn() },
    dojo: { findUnique: jest.fn() },
    classException: { findMany: jest.fn() },
    studentContinuityRecord: { findMany: jest.fn() },
    classVacation: { findMany: jest.fn(), findFirst: jest.fn() },
    classSlot: { count: jest.fn(), findMany: jest.fn(), findFirst: jest.fn() },
    classPass: { findMany: jest.fn() },
    classPassUse: { create: jest.fn(), deleteMany: jest.fn() },
    studentProfile: { findMany: jest.fn() },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.classPass.findMany.mockResolvedValue([]);
    prisma.attendance.findFirst.mockResolvedValue(null);
    prisma.classException.findMany.mockResolvedValue([]);
    prisma.classVacation.findMany.mockResolvedValue([]);
    prisma.studentContinuityRecord.findMany.mockResolvedValue([]);
    prisma.classVacation.findFirst.mockResolvedValue(null);
    prisma.$queryRaw.mockResolvedValue([{ id: 'membership' }]);
    prisma.consentRecord.findMany.mockImplementation(
      ({ where }: { where: { userId: string } }) =>
        Promise.resolve(
          CONSENT_KINDS.map((kind) => ({
            userId: where.userId,
            kind,
            granted: true,
            version: CONSENT_VERSIONS[kind],
            source: 'SELF',
            signerName: null,
            signerIsGuardian: false,
            createdAt: new Date(),
          })),
        ),
    );
    prisma.absenceNotice.findMany.mockResolvedValue([]);
    prisma.absenceNotice.count.mockResolvedValue(0);
    prisma.user.findUnique.mockResolvedValue({ name: 'Ana' });
    prisma.classSlot.findFirst.mockResolvedValue(null);
    prisma.classSlot.findMany.mockResolvedValue([]);
    prisma.$transaction.mockImplementation(
      (ops: Promise<unknown>[] | ((tx: typeof prisma) => Promise<unknown>)) =>
        resolveAction(() =>
          typeof ops === 'function' ? ops(prisma) : Promise.all(ops),
        ),
    );
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AttendanceService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: AuthorizationService,
          useValue: authz,
        },
      ],
    }).compile();

    service = module.get<AttendanceService>(AttendanceService);
  });

  afterEach(() => jest.useRealTimers());

  it('counts late as present', async () => {
    prisma.attendance.upsert.mockResolvedValue({ present: true, late: true });

    await service.markAttendance({
      dojoId: 'dojo-1',
      userId: 'student-1',
      present: false,
      late: true,
      takenById: 'prof-1',
    });

    expect(prisma.attendance.upsert).toHaveBeenCalledWith(
      matching.objectContaining({
        create: matching.objectContaining({
          present: true,
          late: true,
          slotId: '',
        }),
        update: matching.objectContaining({ present: true, late: true }),
      }),
    );
  });

  it('updates only the expected version and returns the confirmed version', async () => {
    prisma.attendance.findUnique
      .mockResolvedValueOnce({ version: 3, present: false, late: false })
      .mockResolvedValueOnce({
        id: 'a1',
        dojoId: 'dojo-1',
        userId: 's1',
        date: new Date('2026-10-15'),
        version: 4,
        present: true,
        late: false,
      });
    prisma.attendance.updateMany.mockResolvedValue({ count: 1 });
    const saved = await service.markAttendanceBatch({
      dojoId: 'dojo-1',
      takenById: 'p',
      items: [{ userId: 's1', present: true, expectedVersion: 3 }],
    });
    expect(prisma.attendance.updateMany).toHaveBeenCalledWith(
      matching.objectContaining({
        where: matching.objectContaining({ userId: 's1', version: 3 }),
        data: matching.objectContaining({ version: { increment: 1 } }),
      }),
    );
    expect(saved[0]).toMatchObject({ version: 4 });
    expect(prisma.auditEvent.create).toHaveBeenCalledWith({
      data: matching.objectContaining({
        actorId: 'p',
        dojoId: 'dojo-1',
        action: 'ATTENDANCE_CORRECTED',
        summary: matching.stringContaining('Ausente → Presente'),
      }),
    });
  });

  it('rejects an older copy without overwriting another instructor’s record', async () => {
    prisma.attendance.findUnique.mockResolvedValue({
      version: 4,
      present: true,
      late: true,
    });
    await expect(
      service.markAttendanceBatch({
        dojoId: 'dojo-1',
        takenById: 'p',
        items: [{ userId: 's1', present: false, expectedVersion: 3 }],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.attendance.updateMany).not.toHaveBeenCalled();
    expect(prisma.attendance.upsert).not.toHaveBeenCalled();
  });

  it('accepts an identical retry after a response was lost', async () => {
    prisma.attendance.findUnique.mockResolvedValue({
      version: 4,
      present: true,
      late: false,
      note: 'Conservar nota',
    });
    const saved = await service.markAttendanceBatch({
      dojoId: 'dojo-1',
      takenById: 'p',
      items: [{ userId: 's1', present: true, late: false, expectedVersion: 3 }],
    });
    expect(saved[0]).toMatchObject({ version: 4, note: 'Conservar nota' });
    expect(prisma.attendance.updateMany).not.toHaveBeenCalled();
  });

  it('detects a concurrent update between reading and writing', async () => {
    prisma.attendance.findUnique
      .mockResolvedValueOnce({ version: 3, present: false, late: false })
      .mockResolvedValueOnce({ version: 4, present: true, late: true });
    prisma.attendance.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.markAttendanceBatch({
        dojoId: 'dojo-1',
        takenById: 'p',
        items: [{ userId: 's1', present: true, expectedVersion: 3 }],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('turns simultaneous creation into a conflict in the batch transaction', async () => {
    prisma.attendance.findUnique.mockResolvedValue(null);
    prisma.attendance.create.mockRejectedValue({ code: 'P2002' });
    await expect(
      service.markAttendanceBatch({
        dojoId: 'dojo-1',
        takenById: 'p',
        items: [{ userId: 's1', present: true, expectedVersion: null }],
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('stores attendance per class of the schedule', async () => {
    prisma.classSlot.count.mockResolvedValue(1);
    prisma.attendance.upsert.mockResolvedValue({});

    await service.markAttendanceBatch({
      dojoId: 'dojo-1',
      takenById: 'prof-1',
      items: [
        { userId: 's1', present: true, slotId: 'slot-kids' },
        { userId: 's2', present: false, slotId: 'slot-kids' },
      ],
    });

    expect(prisma.classSlot.count).toHaveBeenCalledWith({
      where: { dojoId: 'dojo-1', id: { in: ['slot-kids'] } },
    });
    expect(prisma.attendance.upsert).toHaveBeenCalledWith(
      matching.objectContaining({
        where: {
          dojoId_userId_date_slotId: matching.objectContaining({
            userId: 's1',
            slotId: 'slot-kids',
          }),
        },
      }),
    );
  });

  it('rejects classes from another school', async () => {
    prisma.classSlot.count.mockResolvedValue(0);

    await expect(
      service.markAttendanceBatch({
        dojoId: 'dojo-1',
        takenById: 'prof-1',
        items: [{ userId: 's1', present: true, slotId: 'foreign' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.attendance.upsert).not.toHaveBeenCalled();
  });

  it('returns tatami safety data and regulars of the class', async () => {
    prisma.classSlot.count.mockResolvedValue(1);
    prisma.dojoMembership.findMany.mockResolvedValue([
      { userId: 's1', user: { id: 's1', name: 'Ana' } },
      { userId: 's2', user: { id: 's2', name: 'Beto' } },
    ]);
    prisma.attendance.findMany.mockResolvedValue([
      { userId: 's2', present: true, late: false, note: null },
    ]);
    prisma.studentProfile.findMany.mockResolvedValue([
      {
        userId: 's1',
        medicalNotes: 'Asma',
        emergencyName: 'Mamá',
        emergencyPhone: '+56911112222',
      },
    ]);
    prisma.attendance.groupBy.mockResolvedValue([{ userId: 's1' }]);

    const list = await service.getAttendanceForDate(
      'dojo-1',
      'prof-1',
      '2026-09-29',
      'slot-1',
    );

    expect(list[0]).toMatchObject({
      userId: 's1',
      slotId: 'slot-1',
      present: false,
      regular: true,
      medicalNotes: 'Asma',
      emergencyPhone: '+56911112222',
    });
    expect(list[1]).toMatchObject({
      userId: 's2',
      present: true,
      regular: false,
      medicalNotes: null,
    });
  });

  it('limits class attendance to the configured roster', async () => {
    prisma.classSlot.count.mockResolvedValue(1);
    prisma.classSlot.findFirst.mockResolvedValue({
      studentIds: ['s1'],
      rosterConfigured: true,
    });
    prisma.dojoMembership.findMany.mockResolvedValue([
      { userId: 's1', user: { id: 's1', name: 'Ana' } },
      { userId: 's2', user: { id: 's2', name: 'Beto' } },
    ]);
    prisma.attendance.findMany.mockResolvedValue([]);
    prisma.studentProfile.findMany.mockResolvedValue([]);
    prisma.attendance.groupBy.mockResolvedValue([]);

    const list = await service.getAttendanceForDate(
      'dojo-1',
      'prof-1',
      '2026-09-29',
      'slot-1',
    );

    expect(list.map((row) => row.userId)).toEqual(['s1']);
  });

  it('measures each student against the classes they attend', async () => {
    const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
    prisma.dojo.findUnique.mockResolvedValue({ id: 'dojo-1', name: 'Dojo' });
    prisma.dojoMembership.findMany.mockResolvedValue([
      {
        userId: 'kid',
        createdAt: new Date('2026-01-01'),
        user: { id: 'kid', name: 'Kid' },
      },
    ]);
    prisma.attendance.groupBy.mockResolvedValue([
      { date: day('2026-09-01'), slotId: 'kids' },
      { date: day('2026-09-01'), slotId: 'adults' },
      { date: day('2026-09-02'), slotId: 'adults' },
    ]);
    prisma.attendance.findMany.mockResolvedValue([
      { userId: 'kid', date: day('2026-09-01'), slotId: 'kids' },
    ]);

    const metrics = await service.getAttendanceMetrics('dojo-1', 'prof-1');

    expect(metrics.totalClasses).toBe(3);
    expect(metrics.students[0]).toMatchObject({
      attendedClasses: 1,
      totalClasses: 1,
      attendancePercentage: 100,
    });
  });

  it('keeps attendance statistics and follow-up inactivity consistent through a long vacation', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-26T15:00:00Z'));
    prisma.dojo.findUnique.mockResolvedValue({ id: 'dojo-1', name: 'Dojo' });
    prisma.dojoMembership.findMany.mockResolvedValue([
      {
        userId: 'regular',
        createdAt: new Date('2026-01-01'),
        user: { name: 'Regular' },
      },
      {
        userId: 'risk',
        createdAt: new Date('2026-01-01'),
        user: { name: 'Riesgo previo' },
      },
      {
        userId: 'new',
        createdAt: new Date('2026-10-24T15:00:00Z'),
        user: { name: 'Nuevo' },
      },
    ]);
    prisma.attendance.groupBy.mockResolvedValue([
      { date: new Date('2026-10-01'), slotId: '' },
    ]);
    prisma.attendance.findMany.mockResolvedValue([
      { userId: 'regular', date: new Date('2026-10-01'), slotId: '' },
      { userId: 'risk', date: new Date('2026-09-01'), slotId: '' },
    ]);
    prisma.classVacation.findMany.mockResolvedValue([
      {
        id: 'vacation',
        dojoId: 'dojo-1',
        startDate: new Date('2026-10-02'),
        endDate: new Date('2026-10-25'),
        cancelledFrom: null,
        note: 'Vacaciones',
        updatedAt: new Date(),
      },
    ]);
    const result = await service.getAttendanceMetrics('dojo-1', 'prof');
    expect(
      result.students.find((row) => row.userId === 'regular'),
    ).toMatchObject({
      daysSincePresent: 25,
      effectiveDaysSincePresent: 1,
      inactive: false,
      attendancePercentage: 100,
    });
    expect(result.students.find((row) => row.userId === 'risk')).toMatchObject({
      daysSincePresent: 55,
      effectiveDaysSincePresent: 31,
      inactive: true,
    });
    expect(result.students.find((row) => row.userId === 'new')).toMatchObject({
      inactive: false,
      lastPresentAt: null,
    });
    expect(result.totalClasses).toBe(1);
    expect(prisma.classVacation.findMany).toHaveBeenCalledTimes(1);
  });

  it('keeps the attendance metrics teaching-permission check before all data access', async () => {
    authz.assertInstructorInDojo.mockRejectedValue(new ForbiddenException());
    await expect(
      service.getAttendanceMetrics('dojo-1', 'outsider'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.dojo.findUnique).not.toHaveBeenCalled();
    expect(prisma.classVacation.findMany).not.toHaveBeenCalled();
  });
  it('includes only confirmed makeup students beyond the configured roster', async () => {
    prisma.classSlot.count.mockResolvedValue(1);
    prisma.classSlot.findFirst.mockResolvedValue({
      studentIds: ['s1'],
      rosterConfigured: true,
    });
    prisma.dojoMembership.findMany.mockResolvedValue(
      ['s1', 's2', 's3'].map((userId) => ({
        userId,
        user: { id: userId, name: userId },
      })),
    );
    prisma.attendance.findMany.mockResolvedValue([]);
    prisma.studentProfile.findMany.mockResolvedValue([]);
    prisma.attendance.groupBy.mockResolvedValue([]);
    prisma.absenceNotice.findMany
      .mockResolvedValueOnce([{ studentId: 's1' }])
      .mockResolvedValueOnce([{ studentId: 's2' }]);
    const rows = await service.getAttendanceForDate(
      'dojo-1',
      'prof',
      '2099-10-20',
      'slot',
    );
    expect(rows.map((row) => row.userId)).toEqual(['s1', 's2']);
    expect(rows[0]).toMatchObject({ justified: true, present: false });
    expect(rows[1]).toMatchObject({ makeup: true, present: false });
  });

  it.each([undefined, null])(
    'rejects new attendance during a personal pause, including offline version %s',
    async (expectedVersion) => {
      prisma.studentContinuityRecord.findMany.mockResolvedValue([
        {
          studentId: 'student-1',
          events: [
            {
              id: 'pause',
              kind: 'PAUSE',
              sequence: 1,
              startDate: new Date('2026-10-27'),
              endDate: new Date('2026-11-03'),
              cancelledFrom: null,
            },
          ],
        },
      ]);
      await expect(
        service.markAttendance({
          dojoId: 'dojo-1',
          takenById: 'prof',
          userId: 'student-1',
          present: false,
          date: new Date('2026-10-27'),
          expectedVersion,
        }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.attendance.upsert).not.toHaveBeenCalled();
      expect(prisma.attendance.create).not.toHaveBeenCalled();
    },
  );

  it('does not let a withdrawal today invalidate attendance for an earlier active date', async () => {
    prisma.studentContinuityRecord.findMany.mockResolvedValue([
      {
        studentId: 'student-1',
        events: [
          {
            id: 'left',
            kind: 'WITHDRAWAL',
            sequence: 1,
            startDate: new Date('2026-10-27'),
            endDate: null,
            cancelledFrom: null,
          },
        ],
      },
    ]);
    prisma.attendance.upsert.mockResolvedValue({ present: true, late: false });
    await expect(
      service.markAttendance({
        dojoId: 'dojo-1',
        takenById: 'prof',
        userId: 'student-1',
        present: true,
        date: new Date('2026-10-26'),
      }),
    ).resolves.toMatchObject({ present: true });
  });

  it('omits unrecorded paused pupils from a class list while retaining saved historical evidence', async () => {
    prisma.dojoMembership.findMany.mockResolvedValue(
      ['paused-new', 'paused-saved', 'active'].map((userId) => ({
        userId,
        user: { id: userId, name: userId },
      })),
    );
    prisma.studentContinuityRecord.findMany.mockResolvedValue(
      ['paused-new', 'paused-saved'].map((studentId) => ({
        studentId,
        events: [
          {
            id: 'pause',
            kind: 'PAUSE',
            sequence: 1,
            startDate: new Date('2026-10-27'),
            endDate: new Date('2026-11-03'),
            cancelledFrom: null,
          },
        ],
      })),
    );
    prisma.attendance.findMany.mockResolvedValue([
      { userId: 'paused-saved', present: true, late: false, version: 1 },
    ]);
    prisma.studentProfile.findMany.mockResolvedValue([]);
    const result = await service.getAttendanceForDate(
      'dojo-1',
      'prof',
      '2026-10-27',
    );
    expect(result.map((row) => row.userId)).toEqual(['paused-saved', 'active']);
    expect(result[0].present).toBe(true);
  });
  it.each(['2026-10-27', new Date('2026-10-27')])(
    'saves a calendar-only date without a timezone shift: %s',
    async (date) => {
      prisma.attendance.upsert.mockResolvedValue({
        id: 'dated',
        date: new Date('2026-10-27'),
        present: true,
        late: true,
      });
      await service.markAttendance({
        dojoId: 'dojo-1',
        userId: 'student-1',
        takenById: 'prof-1',
        present: false,
        late: true,
        date,
      });
      expect(prisma.attendance.upsert).toHaveBeenCalledWith(
        matching.objectContaining({
          create: matching.objectContaining({
            date: new Date('2026-10-27'),
            present: true,
            late: true,
          }),
        }),
      );
    },
  );

  it('keeps both dates and late state in a versioned offline batch', async () => {
    prisma.attendance.findUnique.mockResolvedValue(null);
    prisma.attendance.create.mockImplementation(
      (q: { data: { date: Date; present: boolean; late: boolean } }) =>
        Promise.resolve({ ...q.data, id: q.data.date.toISOString() }),
    );
    await service.markAttendanceBatch({
      dojoId: 'dojo-1',
      takenById: 'prof-1',
      items: [
        {
          userId: 'student-1',
          present: false,
          late: true,
          date: '2026-10-27',
          expectedVersion: null,
        },
        {
          userId: 'student-1',
          present: true,
          late: false,
          date: '2026-10-28',
          expectedVersion: null,
        },
      ],
    });
    expect(prisma.attendance.create).toHaveBeenNthCalledWith(1, {
      data: matching.objectContaining({
        date: new Date('2026-10-27'),
        late: true,
        present: true,
      }),
    });
    expect(prisma.attendance.create).toHaveBeenNthCalledWith(2, {
      data: matching.objectContaining({
        date: new Date('2026-10-28'),
        late: false,
      }),
    });
  });

  it('reads a prepared roster and makeups within the requested UTC calendar day', async () => {
    prisma.classSlot.count.mockResolvedValue(1);
    prisma.dojoMembership.findMany.mockResolvedValue([]);
    prisma.attendance.findMany.mockResolvedValue([]);
    prisma.studentProfile.findMany.mockResolvedValue([]);
    prisma.attendance.groupBy.mockResolvedValue([]);
    await service.getAttendanceForDate(
      'dojo-1',
      'prof-1',
      '2026-10-27',
      'slot',
    );
    const range = { gte: new Date('2026-10-27'), lt: new Date('2026-10-28') };
    expect(prisma.attendance.findMany).toHaveBeenCalledWith(
      matching.objectContaining({
        where: matching.objectContaining({ date: range }),
      }),
    );
    expect(prisma.absenceNotice.findMany).toHaveBeenCalledWith(
      matching.objectContaining({
        where: matching.objectContaining({ makeupDate: range }),
      }),
    );
  });

  it('updates an existing legacy timestamp without changing its date or losing optimistic locking', async () => {
    const legacy = {
      id: 'legacy',
      dojoId: 'dojo-1',
      userId: 'student-1',
      date: new Date('2026-10-27T03:00:00Z'),
      slotId: '',
      version: 3,
      present: false,
      late: false,
      note: null,
    };
    prisma.attendance.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ ...legacy, version: 4, present: true });
    prisma.attendance.findFirst.mockResolvedValue(legacy);
    prisma.attendance.updateMany.mockResolvedValue({ count: 1 });
    await service.markAttendanceBatch({
      dojoId: 'dojo-1',
      takenById: 'prof-1',
      items: [
        {
          userId: 'student-1',
          date: '2026-10-27',
          present: true,
          expectedVersion: 3,
        },
      ],
    });
    expect(prisma.attendance.create).not.toHaveBeenCalled();
    expect(prisma.attendance.updateMany).toHaveBeenCalledWith(
      matching.objectContaining({
        where: matching.objectContaining({ date: legacy.date, version: 3 }),
      }),
    );
    expect(prisma.attendance.findFirst).toHaveBeenCalledWith(
      matching.objectContaining({
        where: matching.objectContaining({
          date: { gte: new Date('2026-10-27'), lt: new Date('2026-10-28') },
        }),
      }),
    );
  });
});
