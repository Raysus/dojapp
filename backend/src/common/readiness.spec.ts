import {
  daysSince,
  isReadyForExam,
  READY_ATTENDANCE_PCT,
  READY_CONTENT_PCT,
} from './readiness';

describe('readiness', () => {
  it('requires grade, attendance and content thresholds', () => {
    expect(isReadyForExam(READY_ATTENDANCE_PCT, READY_CONTENT_PCT, true)).toBe(
      true,
    );
    expect(
      isReadyForExam(READY_ATTENDANCE_PCT - 1, READY_CONTENT_PCT, true),
    ).toBe(false);
    expect(
      isReadyForExam(READY_ATTENDANCE_PCT, READY_CONTENT_PCT - 1, true),
    ).toBe(false);
    expect(isReadyForExam(100, 100, false)).toBe(false);
  });

  it('counts whole days since last presence', () => {
    const now = new Date('2026-08-31T15:00:00.000Z');
    expect(daysSince(new Date('2026-08-17T12:00:00.000Z'), now)).toBe(14);
    expect(daysSince(null, now)).toBeNull();
  });
});
