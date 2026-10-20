export type AttendanceSample = {
  date: Date;
  slotId: string;
  present: boolean;
  justified: boolean;
};
/** Only recorded, past sessions count. Day totals never duplicate per-class records. */
export function attendanceAlert(samples: AttendanceSample[]) {
  const specificDays = new Set(
    samples
      .filter((s) => s.slotId)
      .map((s) => s.date.toISOString().slice(0, 10)),
  );
  const rows = samples
    .filter(
      (s) => s.slotId || !specificDays.has(s.date.toISOString().slice(0, 10)),
    )
    .sort(
      (a, b) =>
        b.date.getTime() - a.date.getTime() || a.slotId.localeCompare(b.slotId),
    );
  const eligible = rows.filter((s) => s.present || !s.justified);
  let consecutive = 0;
  // Multiple sessions on the same date have no reliable chronological ordering in Attendance.
  // A presence or justified absence anywhere on a day breaks the consecutive-day streak.
  for (const date of [
    ...new Set(rows.map((s) => s.date.toISOString().slice(0, 10))),
  ]) {
    const day = rows.filter((s) => s.date.toISOString().slice(0, 10) === date);
    if (day.some((s) => s.present || s.justified)) break;
    consecutive++;
  }
  const present = eligible.filter((s) => s.present).length;
  const percentage = eligible.length
    ? Math.round((present / eligible.length) * 100)
    : null;
  return {
    consecutive,
    recorded: eligible.length,
    present,
    percentage,
    consecutiveAlert: consecutive >= 3,
    lowAttendance: eligible.length >= 4 && present / eligible.length < 0.6,
  };
}
