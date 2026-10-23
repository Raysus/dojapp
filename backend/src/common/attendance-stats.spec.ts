import { summarizeAttendance } from './attendance-stats';

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe('summarizeAttendance', () => {
  const sessions = [
    { date: d('2026-09-01'), slotId: 'kids' },
    { date: d('2026-09-03'), slotId: 'kids' },
    { date: d('2026-09-01'), slotId: 'adults' },
    { date: d('2026-09-02'), slotId: 'adults' },
    { date: d('2026-09-03'), slotId: 'adults' },
    { date: d('2026-09-04'), slotId: 'adults' },
  ];

  it('measures each student only against the classes they attend', () => {
    const stats = summarizeAttendance(sessions, [
      { userId: 'kid', date: d('2026-09-01'), slotId: 'kids' },
      { userId: 'adult', date: d('2026-09-01'), slotId: 'adults' },
      { userId: 'adult', date: d('2026-09-04'), slotId: 'adults' },
    ]);

    expect(stats.totalSessions).toBe(6);
    expect(stats.forUser('kid')).toMatchObject({
      attended: 1,
      total: 2,
      percentage: 50,
    });
    expect(stats.forUser('adult')).toMatchObject({
      attended: 2,
      total: 4,
      percentage: 50,
    });
    expect(stats.forUser('adult').lastPresentAt).toEqual(d('2026-09-04'));
  });

  it('adds up every class a student trains in', () => {
    const stats = summarizeAttendance(sessions, [
      { userId: 'helper', date: d('2026-09-01'), slotId: 'kids' },
      { userId: 'helper', date: d('2026-09-01'), slotId: 'adults' },
    ]);
    expect(stats.forUser('helper')).toMatchObject({
      attended: 2,
      total: 6,
      percentage: 33,
    });
  });

  it('measures students who never came against all sessions', () => {
    const stats = summarizeAttendance(sessions, []);
    expect(stats.forUser('new')).toEqual({
      attended: 0,
      total: 6,
      percentage: 0,
      lastPresentAt: null,
    });
  });
});
