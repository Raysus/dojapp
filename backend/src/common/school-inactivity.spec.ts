import { Prisma } from '@prisma/client';
import { schoolInactivity } from './school-inactivity';
import type { ContinuityEvent } from '../school-records/continuity.rules';

describe('inactivity with individual pauses', () => {
  const now = new Date('2026-10-27T15:00:00Z');
  const db = {
    classException: { findMany: jest.fn() },
    classVacation: { findMany: jest.fn() },
    studentContinuityRecord: { findMany: jest.fn() },
  };
  const pause: ContinuityEvent = {
    id: 'pause',
    kind: 'PAUSE',
    sequence: 1,
    startDate: new Date('2026-10-02'),
    endDate: new Date('2026-10-26'),
    cancelledFrom: null,
  };
  beforeEach(() => {
    jest.resetAllMocks();
    db.classException.findMany.mockResolvedValue([]);
    db.classVacation.findMany.mockResolvedValue([]);
    db.studentContinuityRecord.findMany.mockResolvedValue([
      { studentId: 'student', events: [pause] },
    ]);
  });
  const classify = async (last = '2026-10-01') =>
    (
      await schoolInactivity(
        db as unknown as Prisma.TransactionClient,
        'school',
        [{ userId: 'student', createdAt: new Date('2026-01-01') }],
        [{ date: new Date('2026-01-01') }],
        [{ userId: 'student', date: new Date(last) }],
        now,
      )
    ).get('student')!;

  it('does not label a completed individual pause as dropout inactivity', async () => {
    expect(await classify()).toMatchObject({
      daysSincePresent: 26,
      effectiveDaysSincePresent: 1,
      inactive: false,
    });
  });
  it('retains inactivity that was documented before the pause', async () => {
    expect(await classify('2026-09-01')).toMatchObject({
      daysSincePresent: 56,
      effectiveDaysSincePresent: 31,
      inactive: true,
    });
  });
  it.each(['PAUSE', 'WITHDRAWAL'] as const)(
    'does not raise an inactivity signal during a current %s',
    async (kind) => {
      db.studentContinuityRecord.findMany.mockResolvedValue([
        {
          studentId: 'student',
          events: [
            {
              ...pause,
              kind,
              endDate: kind === 'PAUSE' ? new Date('2026-10-30') : null,
            },
          ],
        },
      ]);
      expect(await classify('2026-09-01')).toMatchObject({
        inactive: false,
        atRisk: false,
        kind: null,
      });
    },
  );
  it('does not subtract a whole-school closure twice when it overlaps a personal pause', async () => {
    db.classException.findMany.mockResolvedValue([
      {
        dojoId: 'school',
        slotId: '',
        date: new Date('2026-10-15'),
        status: 'CANCELLED',
      },
    ]);
    expect(await classify()).toMatchObject({ effectiveDaysSincePresent: 1 });
  });
  it('a return resumes the previous clock without counting withdrawn days as absences', async () => {
    db.studentContinuityRecord.findMany.mockResolvedValue([
      {
        studentId: 'student',
        events: [
          { ...pause, kind: 'WITHDRAWAL', endDate: null },
          {
            ...pause,
            id: 'return',
            kind: 'RETURN',
            sequence: 2,
            startDate: new Date('2026-10-26'),
            endDate: null,
          },
        ],
      },
    ]);
    expect(await classify()).toMatchObject({
      effectiveDaysSincePresent: 2,
      inactive: false,
    });
  });
});
