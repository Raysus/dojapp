import { describe, expect, it } from 'vitest';
import { attendanceStatusLabel, cycleAttendanceMark, setAttendanceStatus } from './attendanceMark';

describe('attendanceMark', () => {
  it('cycles absent → present → late → absent', () => {
    const present = cycleAttendanceMark({ present: false, late: false });
    expect(present).toEqual({ present: true, late: false });
    expect(attendanceStatusLabel(present)).toBe('Presente');

    const late = cycleAttendanceMark(present);
    expect(late).toEqual({ present: true, late: true });
    expect(attendanceStatusLabel(late)).toBe('Tarde');

    const absent = cycleAttendanceMark(late);
    expect(absent).toEqual({ present: false, late: false });
    expect(attendanceStatusLabel(absent)).toBe('Ausente');
  });

  it('sets presente, ausente and tarde in one tap', () => {
    expect(setAttendanceStatus('present')).toEqual({ present: true, late: false });
    expect(setAttendanceStatus('late')).toEqual({ present: true, late: true });
    expect(setAttendanceStatus('absent')).toEqual({ present: false, late: false });
  });
});
