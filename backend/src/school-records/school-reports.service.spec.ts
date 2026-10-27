import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  Attendance,
  ClassException,
  StudentContinuityEvent,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { assertReportAccess } from '../school-functions/function-access';
import { SchoolReportsService } from './school-reports.service';
jest.mock('../school-functions/function-access', () => ({
  assertReportAccess: jest.fn(),
}));
type Member = { userId: string; createdAt: Date; user: { name: string } };
type History = {
  studentId: string;
  student: { name: string };
  createdAt: Date;
  events: StudentContinuityEvent[];
};
describe('SchoolReportsService documented attendance and continuity', () => {
  let members: Member[], records: Attendance[], history: History[];
  let role: 'PROFESSOR' | 'INSTRUCTOR' | 'STUDENT';
  const slot = {
    id: 'kids',
    dojoId: 'school',
    name: 'Infantil',
    startTime: '18:00',
    endTime: '19:00',
    studentIds: ['s1'],
    rosterConfigured: true,
  };
  const db = {
    dojo: { findUnique: jest.fn() },
    dojoMembership: { findMany: jest.fn(), findUnique: jest.fn() },
    attendance: { findMany: jest.fn() },
    absenceNotice: { findMany: jest.fn() },
    classException: { findMany: jest.fn() },
    classVacation: { findMany: jest.fn() },
    classSlot: { findMany: jest.fn() },
    studentContinuityRecord: { findMany: jest.fn() },
    user: { findMany: jest.fn() },
  };
  let service: SchoolReportsService;
  const member = (userId: string, date = '2026-01-01T15:00:00Z'): Member => ({
    userId,
    user: { name: 'Alumno ' + userId },
    createdAt: new Date(date),
  });
  const attendance = (change: Partial<Attendance> = {}): Attendance => ({
    id: 'a1',
    dojoId: 'school',
    userId: 's1',
    takenById: 'actor',
    date: new Date('2026-10-20'),
    slotId: 'kids',
    present: true,
    late: false,
    note: null,
    version: 1,
    ...change,
  });
  const event = (
    change: Partial<StudentContinuityEvent> = {},
  ): StudentContinuityEvent => ({
    id: 'e1',
    recordId: 'r1',
    kind: 'WITHDRAWAL',
    sequence: 1,
    startDate: new Date('2026-10-20'),
    endDate: null,
    cancelledFrom: null,
    reason: 'Motivo privado',
    createdById: 'actor',
    requestId: 'request',
    payloadHash: 'hash',
    createdAt: new Date('2026-10-20T15:00:00Z'),
    ...change,
  });
  const ownHistory = (
    studentId: string,
    events: StudentContinuityEvent[],
  ): History => ({
    studentId,
    student: { name: 'Alumno ' + studentId },
    createdAt: new Date(),
    events,
  });
  const report = (group?: string, student?: string) =>
    service.report(
      'school',
      'actor',
      '2026-10-01',
      '2026-10-27',
      group,
      student,
    );
  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-10-27T15:00:00Z'));
    members = [member('s1'), member('s2')];
    records = [];
    history = [];
    role = 'PROFESSOR';
    db.dojo.findUnique.mockResolvedValue({
      id: 'school',
      name: 'Dojo de prueba',
    });
    db.dojoMembership.findMany.mockImplementation(
      (q: { where: { userId?: string } }) =>
        Promise.resolve(
          members.filter((m) => !q.where.userId || m.userId === q.where.userId),
        ),
    );
    db.dojoMembership.findUnique.mockImplementation(() =>
      Promise.resolve({ role }),
    );
    db.attendance.findMany.mockImplementation(() => Promise.resolve(records));
    db.absenceNotice.findMany.mockResolvedValue([]);
    db.classException.findMany.mockResolvedValue([]);
    db.classVacation.findMany.mockResolvedValue([]);
    db.classSlot.findMany.mockResolvedValue([{ ...slot }]);
    db.studentContinuityRecord.findMany.mockImplementation(() =>
      Promise.resolve(history),
    );
    db.user.findMany.mockResolvedValue([]);
    service = new SchoolReportsService(db as unknown as PrismaService);
  });
  afterEach(() => jest.useRealTimers());
  it('denies access before reading records', async () => {
    jest
      .mocked(assertReportAccess)
      .mockRejectedValueOnce(new ForbiddenException());
    await expect(report()).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.attendance.findMany).not.toHaveBeenCalled();
  });
  it.each([
    ['2026-10-28', '2026-10-27'],
    ['2026-10-01', '2026-10-28'],
    ['2025-01-01', '2026-10-27'],
    ['2026-02-30', '2026-10-27'],
  ])('rejects invalid range %s to %s', async (from, until) => {
    await expect(
      service.report('school', 'actor', from, until),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.attendance.findMany).not.toHaveBeenCalled();
  });
  it('queries the school, student and slot with an inclusive end calendar day', async () => {
    records = [attendance({ date: new Date('2026-10-27T21:15:00Z') })];
    expect((await report('kids', 's1')).attendance).toHaveLength(1);
    expect(db.attendance.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          dojoId: 'school',
          slotId: 'kids',
          userId: 's1',
          date: { gte: new Date('2026-10-01'), lt: new Date('2026-10-28') },
        },
        take: 50001,
      }),
    );
    expect(db.absenceNotice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          dojoId: 'school',
          status: 'JUSTIFIED',
          studentId: 's1',
          date: { gte: new Date('2026-10-01'), lt: new Date('2026-10-28') },
        },
      }),
    );
    expect(assertReportAccess).toHaveBeenNthCalledWith(
      2,
      db,
      'school',
      'actor',
    );
  });
  it('removes justified absences from the percentage denominator without inventing missing records', async () => {
    records = [
      attendance(),
      attendance({
        id: 'a2',
        date: new Date('2026-10-21T21:00:00Z'),
        present: false,
      }),
      attendance({ id: 'a3', date: new Date('2026-10-22'), present: false }),
    ];
    db.absenceNotice.findMany.mockResolvedValue([
      { studentId: 's1', date: new Date('2026-10-21'), slotId: 'kids' },
    ]);
    const result = await report();
    expect(result.students.find((s) => s.studentId === 's1')).toMatchObject({
      recorded: 3,
      present: 1,
      absent: 1,
      justified: 1,
      percentage: 50,
    });
    expect(result.students.find((s) => s.studentId === 's2')).toMatchObject({
      recorded: 0,
      absent: 0,
      percentage: null,
    });
    expect(result.summary).toMatchObject({ recorded: 3, withoutRecords: 1 });
  });
  it('deduplicates by student, date and slot, counting late arrivals as present', async () => {
    records = [
      attendance({ present: false }),
      attendance({
        id: 'a2',
        date: new Date('2026-10-20T21:00:00Z'),
        present: false,
        late: true,
      }),
    ];
    const result = await report();
    expect(result.attendance).toHaveLength(1);
    expect(result.students[0]).toMatchObject({
      recorded: 1,
      present: 1,
      late: 1,
      absent: 0,
      percentage: 100,
    });
  });
  it('retains suspended and paused source records while excluding them from absence totals', async () => {
    records = [
      attendance({ present: false }),
      attendance({ id: 'a2', date: new Date('2026-10-21'), present: false }),
    ];
    db.classException.findMany.mockResolvedValue([
      {
        id: 'closed',
        dojoId: 'school',
        date: new Date('2026-10-20'),
        slotId: 'kids',
        status: 'CANCELLED',
      } as ClassException,
    ]);
    history = [
      ownHistory('s1', [
        event({
          kind: 'PAUSE',
          startDate: new Date('2026-10-21'),
          endDate: new Date('2026-10-27'),
        }),
      ]),
    ];
    const result = await report();
    expect(result.attendance.map((a) => a.excludedReason)).toEqual([
      'Clase suspendida',
      'Pausa individual',
    ]);
    expect(result.students[0]).toMatchObject({
      recorded: 0,
      absent: 0,
      excluded: 2,
      percentage: null,
    });
    expect(result.summary.paused).toBe(1);
  });
  it('does not infer withdrawal from lack of attendance', async () => {
    records = [attendance({ userId: 's2', present: false })];
    const result = await report();
    expect(result.summary.withdrawals).toBe(0);
    expect(result.summary.withdrawalRate).toBe(0);
    expect(result.students.find((s) => s.studentId === 's1')?.state).toBe(
      'ACTIVE',
    );
  });
  it('defines withdrawal rate against the opening cohort and counts each withdrawn student once', async () => {
    members.push(member('new', '2026-10-15T15:00:00Z'));
    history = [
      ownHistory('s1', [
        event(),
        event({
          id: 'e2',
          kind: 'RETURN',
          sequence: 2,
          startDate: new Date('2026-10-21'),
        }),
        event({ id: 'e3', sequence: 3, startDate: new Date('2026-10-22') }),
      ]),
      ownHistory('new', [event({ id: 'enew' })]),
    ];
    expect((await report()).summary).toMatchObject({
      cohortAtStart: 2,
      withdrawals: 2,
      cohortWithdrawals: 1,
      withdrawalRate: 50,
      returns: 1,
    });
  });
  it('filters the cohort and continuity events to the selected class', async () => {
    history = [ownHistory('s2', [event()])];
    const result = await report('kids');
    expect(result.students.map((s) => s.studentId)).toEqual(['s1']);
    expect(result.events).toEqual([]);
    expect(result.summary).toMatchObject({
      cohortAtStart: 1,
      cohortWithdrawals: 0,
      withdrawals: 0,
    });
  });
  it('keeps historical attendance when the student no longer has current membership', async () => {
    members = [];
    records = [attendance({ userId: 'historical' })];
    db.user.findMany.mockResolvedValue([
      { id: 'historical', name: 'Alumno anterior' },
    ]);
    const result = await report();
    expect(result.students[0].name).toBe('Alumno anterior');
    expect(result.summary.cohortAtStart).toBe(0);
    expect(result.summary.withdrawalRate).toBeNull();
    expect(db.user.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['historical'] } },
      select: { id: true, name: true },
    });
  });
  it('masks reasons for authorized auditors and grants no write capability', async () => {
    role = 'STUDENT';
    history = [ownHistory('s1', [event()])];
    const result = await report();
    expect(result.canManage).toBe(false);
    expect(result.events[0].reason).toBeNull();
  });
  it('shows reasons to teaching staff without granting instructor management', async () => {
    role = 'INSTRUCTOR';
    history = [ownHistory('s1', [event()])];
    const result = await report();
    expect(result.canManage).toBe(false);
    expect(result.events[0].reason).toBe('Motivo privado');
  });
  it('rejects groups belonging to a different school', async () => {
    await expect(report('foreign')).rejects.toBeInstanceOf(BadRequestException);
  });
  it('rejects a student absent from the authorized school report', async () => {
    await expect(report(undefined, 'foreign')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
  it('rejects truncation instead of displaying incomplete totals', async () => {
    records = Array.from({ length: 50001 }, (_, i) =>
      attendance({ id: String(i) }),
    );
    await expect(report()).rejects.toBeInstanceOf(BadRequestException);
  });
  it('rechecks access before releasing the report', async () => {
    jest
      .mocked(assertReportAccess)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new ForbiddenException());
    await expect(report()).rejects.toBeInstanceOf(ForbiddenException);
  });
});
