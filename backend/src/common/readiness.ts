export const READY_ATTENDANCE_PCT = 70;
export const READY_CONTENT_PCT = 80;
export const INACTIVE_AFTER_DAYS = 14;

export function isReadyForExam(
  attendancePercentage: number,
  contentPercentage: number,
  hasGrade: boolean,
) {
  return (
    hasGrade &&
    attendancePercentage >= READY_ATTENDANCE_PCT &&
    contentPercentage >= READY_CONTENT_PCT
  );
}

export function daysSince(date: Date | null | undefined, now = new Date()) {
  if (!date) return null;
  const ms = startOfUtcDay(now).getTime() - startOfUtcDay(date).getTime();
  return Math.max(0, Math.floor(ms / 86_400_000));
}

function startOfUtcDay(date: Date) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}
