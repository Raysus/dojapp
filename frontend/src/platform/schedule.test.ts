import { describe, expect, it } from 'vitest';
import { pickDefaultSlot, slotStatus, slotsForDate, weekdayOfDate } from './schedule';

const slots = [
  { id: 'kids', weekday: 2, startTime: '17:30', endTime: '18:30' },
  { id: 'adults', weekday: 2, startTime: '19:30', endTime: '21:00' },
  { id: 'thu', weekday: 4, startTime: '19:30', endTime: null },
];

describe('schedule helpers', () => {
  it('knows the weekday of a date', () => {
    expect(weekdayOfDate('2026-09-29')).toBe(2);
    expect(weekdayOfDate('2026-10-04')).toBe(7);
  });

  it('lists the classes of that day in order', () => {
    expect(slotsForDate(slots, '2026-09-29').map(s => s.id)).toEqual(['kids', 'adults']);
    expect(slotsForDate(slots, '2026-09-30')).toEqual([]);
  });

  it('opens the class being taught, or the closest one', () => {
    expect(pickDefaultSlot(slots, '2026-09-29', '18:00')).toBe('kids');
    expect(pickDefaultSlot(slots, '2026-09-29', '19:10')).toBe('adults');
    expect(pickDefaultSlot(slots, '2026-09-29', '22:30')).toBe('adults');
    expect(pickDefaultSlot(slots, '2026-09-29', '10:00')).toBe('kids');
  });

  it('falls back to the day list without a class', () => {
    expect(pickDefaultSlot(slots, '2026-09-30', '19:00')).toBe('');
  });

  it('labels a class as upcoming, in progress, or finished', () => {
    expect(slotStatus(slots[0], '17:00')).toBe('Próxima');
    expect(slotStatus(slots[0], '18:00')).toBe('En curso');
    expect(slotStatus(slots[0], '19:00')).toBe('Terminó');
  });
});
