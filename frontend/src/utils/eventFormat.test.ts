import { describe, expect, it } from 'vitest';
import { formatEventWhen, isUpcomingEvent } from './eventFormat';

describe('eventFormat', () => {
  it('marks today and later as upcoming', () => {
    expect(isUpcomingEvent('2026-09-24', '2026-09-24')).toBe(true);
    expect(isUpcomingEvent('2026-09-25', '2026-09-24')).toBe(true);
    expect(isUpcomingEvent('2026-09-23', '2026-09-24')).toBe(false);
  });

  it('joins day and optional time', () => {
    expect(formatEventWhen('2026-10-04', '10:00')).toMatch(/10:00/);
    expect(formatEventWhen('2026-10-04')).not.toMatch(/·/);
  });
});
