import { BadRequestException } from '@nestjs/common';
import { startOfDay } from 'date-fns';
import {
  attendanceCalendarKey,
  attendanceDate,
  isAttendanceCalendarDate,
} from './attendance-date';

describe('attendance calendar dates independent of process timezone', () => {
  afterEach(() => jest.useRealTimers());
  it.each(['2026-10-27', '2026-04-05', '2026-09-06', '2024-02-29'])(
    'anchors date-only %s to UTC midnight',
    (value) => {
      expect(attendanceDate(value).toISOString()).toBe(
        value + 'T00:00:00.000Z',
      );
      expect(attendanceCalendarKey(value)).toBe(value);
      expect(isAttendanceCalendarDate(value)).toBe(true);
    },
  );
  it('accepts a date-only Date transformed by a DTO without moving it to yesterday', () => {
    expect(attendanceDate(new Date('2026-10-27')).toISOString()).toBe(
      '2026-10-27T00:00:00.000Z',
    );
  });
  it('uses the current Chilean calendar date when no date is sent', () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-28T01:00:00Z'));
    expect(attendanceDate().toISOString()).toBe('2026-10-27T00:00:00.000Z');
    expect(attendanceCalendarKey()).toBe('2026-10-27');
  });
  it('retains the previous local-day interpretation of explicit legacy timestamps', () => {
    const stamp = '2026-10-27T19:21:00.000Z';
    expect(attendanceDate(stamp)).toEqual(startOfDay(new Date(stamp)));
    expect(attendanceDate(new Date(stamp))).toEqual(
      startOfDay(new Date(stamp)),
    );
    expect(isAttendanceCalendarDate(stamp)).toBe(false);
  });
  it.each(['2026-02-30', '2026-13-01', 'not-a-date'])(
    'rejects invalid date %s instead of silently shifting it',
    (value) => {
      expect(() => attendanceDate(value)).toThrow(BadRequestException);
      expect(() => attendanceCalendarKey(value)).toThrow(BadRequestException);
    },
  );
});
