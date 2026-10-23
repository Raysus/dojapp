import { currentMonth, monthRange, nextPlanChargeOn } from './finance.util';

describe('finance.util', () => {
  it('builds the current UTC month range', () => {
    const { from, to } = monthRange('2026-09');
    expect(from.toISOString().slice(0, 10)).toBe('2026-09-01');
    expect(to.toISOString().slice(0, 10)).toBe('2026-09-30');
  });

  it('returns the current month as YYYY-MM', () => {
    expect(currentMonth(new Date('2026-09-19T15:00:00.000Z'))).toBe('2026-09');
  });

  it('advances the plan charge to next month when the day already passed', () => {
    const next = nextPlanChargeOn(
      new Date('2026-01-10T12:00:00.000Z'),
      new Date('2026-09-19T12:00:00.000Z'),
    );
    expect(next.toISOString().slice(0, 10)).toBe('2026-10-10');
  });

  it('keeps this month when the plan day is still ahead', () => {
    const next = nextPlanChargeOn(
      new Date('2026-01-25T12:00:00.000Z'),
      new Date('2026-09-19T12:00:00.000Z'),
    );
    expect(next.toISOString().slice(0, 10)).toBe('2026-09-25');
  });
});
