import { BadRequestException } from '@nestjs/common';
import { startOfDay } from 'date-fns';
import { nowInChile } from '../schedule/schedule.util';
import { validDay } from '../school-management/continuity-access';
export const ATTENDANCE_DAY_MS = 86400000;
/** A date-only value is a calendar identifier, never a browser/server local instant. */
export function isAttendanceCalendarDate(value?: string | Date) {
  return (
    value === undefined ||
    (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) ||
    (value instanceof Date &&
      Number.isFinite(value.getTime()) &&
      value.getUTCHours() === 0 &&
      value.getUTCMinutes() === 0 &&
      value.getUTCSeconds() === 0 &&
      value.getUTCMilliseconds() === 0)
  );
}
export function attendanceDate(value?: string | Date): Date {
  if (value === undefined) return validDay(nowInChile().date);
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return validDay(value);
  const parsed = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(parsed.getTime()))
    throw new BadRequestException('La fecha de asistencia no es válida.');
  if (isAttendanceCalendarDate(parsed) && value instanceof Date)
    return new Date(parsed);
  // Explicit legacy timestamps retain their existing local-day interpretation.
  return startOfDay(parsed);
}
export function attendanceCalendarKey(value?: string | Date) {
  if (value === undefined) return nowInChile().date;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return validDay(value).toISOString().slice(0, 10);
  const parsed = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(parsed.getTime()))
    throw new BadRequestException('La fecha de asistencia no es válida.');
  return parsed.toISOString().slice(0, 10);
}
