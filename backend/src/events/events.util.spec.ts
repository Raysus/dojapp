import { isUpcomingDate, todayInChile } from './events.util';

describe('events.util', () => {
  it('treats today and later as upcoming', () => {
    expect(isUpcomingDate('2026-09-24', '2026-09-24')).toBe(true);
    expect(isUpcomingDate('2026-09-25', '2026-09-24')).toBe(true);
    expect(isUpcomingDate('2026-09-23', '2026-09-24')).toBe(false);
  });

  it('formats Chile calendar day as YYYY-MM-DD', () => {
    expect(todayInChile(new Date('2026-09-24T15:00:00.000Z'))).toMatch(
      /^\d{4}-\d{2}-\d{2}$/,
    );
  });
});
