import { allocateRoster } from './schedule.util';
import { nextClass, nowInChile, startOfChileDay } from './schedule.util';

describe('schedule utils', () => {
  // Tuesday 2026-09-29 18:30 in Santiago (UTC-3 in September)
  const tuesdayEvening = new Date('2026-09-29T21:30:00.000Z');

  it('reads weekday and time in Chile', () => {
    expect(nowInChile(tuesdayEvening)).toEqual({
      weekday: 2,
      time: '18:30',
      date: '2026-09-29',
    });
  });

  it('starts the Chilean calendar day correctly when midnight is skipped', () => {
    const start = startOfChileDay(new Date('2026-09-06'));
    expect(nowInChile(start)).toMatchObject({
      date: '2026-09-06',
      time: '01:00',
    });
    expect(nowInChile(new Date(start.getTime() - 60000)).date).toBe(
      '2026-09-05',
    );
  });

  it('picks a later class today', () => {
    const next = nextClass(
      [
        { id: 'a', weekday: 2, startTime: '17:00' },
        { id: 'b', weekday: 2, startTime: '19:30' },
        { id: 'c', weekday: 4, startTime: '19:30' },
      ],
      tuesdayEvening,
    );
    expect(next).toMatchObject({
      slot: { id: 'b' },
      daysAhead: 0,
      date: '2026-09-29',
    });
  });

  it('wraps to next week when today already passed', () => {
    const next = nextClass(
      [{ id: 'a', weekday: 2, startTime: '17:00' }],
      tuesdayEvening,
    );
    expect(next).toMatchObject({ daysAhead: 7, date: '2026-10-06' });
  });

  it('returns null without schedule', () => {
    expect(nextClass([], tuesdayEvening)).toBeNull();
  });
});

describe('class capacity allocation', () => {
  it('keeps the waiting order and promotes the first student when a place opens', () => {
    expect(allocateRoster(['a', 'b', 'c'], ['c', 'b', 'd'], 1)).toEqual({
      studentIds: ['b'],
      waitlistStudentIds: ['c', 'd'],
      rosterConfigured: true,
    });
  });
  it('deduplicates and admits the whole group when capacity is removed', () => {
    expect(allocateRoster(['a', 'b'], ['b', 'a', 'b', 'c'], null)).toEqual({
      studentIds: ['a', 'b', 'c'],
      waitlistStudentIds: [],
      rosterConfigured: true,
    });
  });
});
