export type AttendanceMark = { present: boolean; late: boolean };

export function cycleAttendanceMark(current: AttendanceMark): AttendanceMark {
  if (!current.present && !current.late) return { present: true, late: false };
  if (current.present && !current.late) return { present: true, late: true };
  return { present: false, late: false };
}

export function attendanceStatusLabel(mark: AttendanceMark): 'Ausente' | 'Presente' | 'Tarde' {
  if (mark.late) return 'Tarde';
  if (mark.present) return 'Presente';
  return 'Ausente';
}
