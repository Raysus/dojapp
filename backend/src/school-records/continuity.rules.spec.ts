import { Prisma } from '@prisma/client';
import {
  eligibleOn,
  loadContinuityEvents,
  nonTrainingDates,
  studentStateOn,
  type ContinuityEvent,
} from './continuity.rules';

const event = (
  kind: ContinuityEvent['kind'],
  start: string,
  sequence = 1,
  patch: Partial<ContinuityEvent> = {},
): ContinuityEvent => ({
  id: 'event-' + sequence,
  kind,
  sequence,
  startDate: new Date(start),
  endDate: null,
  cancelledFrom: null,
  ...patch,
});
describe('individual continuity dates', () => {
  it('keeps a student active when no pause or withdrawal is documented', () => {
    expect(studentStateOn([], '2026-10-27')).toBe('ACTIVE');
  });
  it('includes both pause dates, restores the following day and does not rewrite earlier dates', () => {
    const events = [
      event('PAUSE', '2026-10-20', 1, { endDate: new Date('2026-10-27') }),
    ];
    expect(studentStateOn(events, '2026-10-19')).toBe('ACTIVE');
    expect(studentStateOn(events, '2026-10-20')).toBe('PAUSED');
    expect(studentStateOn(events, '2026-10-27')).toBe('PAUSED');
    expect(studentStateOn(events, '2026-10-28')).toBe('ACTIVE');
  });
  it('retains a withdrawn state until an explicit return, irrespective of an expired pause', () => {
    const events = [
      event('PAUSE', '2026-10-01', 1, { endDate: new Date('2026-10-05') }),
      event('WITHDRAWAL', '2026-10-03', 2),
      event('RETURN', '2026-10-20', 3),
    ];
    expect(studentStateOn(events, '2026-10-19')).toBe('WITHDRAWN');
    expect(studentStateOn(events, '2026-10-20')).toBe('ACTIVE');
    expect(studentStateOn(events, '2026-10-02')).toBe('PAUSED');
  });
  it('uses sequence for same-day transitions rather than random identifier order', () => {
    const events = [
      event('RETURN', '2026-10-20', 2),
      event('WITHDRAWAL', '2026-10-20', 1),
    ];
    expect(studentStateOn(events, '2026-10-20')).toBe('ACTIVE');
    expect(
      studentStateOn(
        [events[0], event('WITHDRAWAL', '2026-10-20', 3)],
        '2026-10-20',
      ),
    ).toBe('WITHDRAWN');
  });
  it('withdraws a pause from its cancellation date and preserves earlier coverage', () => {
    const events = [
      event('PAUSE', '2026-10-01', 1, {
        endDate: new Date('2026-10-31'),
        cancelledFrom: new Date('2026-10-20'),
      }),
    ];
    expect(studentStateOn(events, '2026-10-19')).toBe('PAUSED');
    expect(studentStateOn(events, '2026-10-20')).toBe('ACTIVE');
    expect([...nonTrainingDates(events, '2026-10-18', '2026-10-23')]).toEqual([
      '2026-10-18',
      '2026-10-19',
    ]);
  });
  it('clips and deduplicates overlapping pauses for inactivity clocks', () => {
    const events = [
      event('PAUSE', '2026-10-01', 1, { endDate: new Date('2026-10-22') }),
      event('PAUSE', '2026-10-20', 2, { endDate: new Date('2026-10-25') }),
    ];
    expect([...nonTrainingDates(events, '2026-10-20', '2026-10-27')]).toEqual([
      '2026-10-20',
      '2026-10-21',
      '2026-10-22',
      '2026-10-23',
      '2026-10-24',
      '2026-10-25',
    ]);
  });
  it('excludes withdrawal days before a return while retaining evidence before the withdrawal', () => {
    const events = [
      event('WITHDRAWAL', '2026-10-20'),
      event('RETURN', '2026-10-25', 2),
    ];
    expect([...nonTrainingDates(events, '2026-10-18', '2026-10-27')]).toEqual([
      '2026-10-20',
      '2026-10-21',
      '2026-10-22',
      '2026-10-23',
      '2026-10-24',
    ]);
  });
  it('a same-day withdrawal and return consumes no inactivity day', () => {
    expect(
      nonTrainingDates(
        [event('WITHDRAWAL', '2026-10-20'), event('RETURN', '2026-10-20', 2)],
        '2026-10-18',
        '2026-10-27',
      ).size,
    ).toBe(0);
  });
  it('never queries all records for an empty student list', async () => {
    const findMany = jest.fn();
    const db = {
      studentContinuityRecord: { findMany },
    } as unknown as Prisma.TransactionClient;
    expect(await loadContinuityEvents(db, 'school', [])).toEqual(new Map());
    expect(findMany).not.toHaveBeenCalled();
  });
  it('scopes eligibility to the school and student and evaluates the requested date', async () => {
    const findMany = jest.fn().mockResolvedValue([
      {
        studentId: 'student',
        events: [
          event('PAUSE', '2026-10-20', 1, {
            endDate: new Date('2026-10-27'),
          }),
        ],
      },
    ]);
    const db = {
      studentContinuityRecord: { findMany },
    } as unknown as Prisma.TransactionClient;
    expect(
      await eligibleOn(db, 'school', 'student', new Date('2026-10-27')),
    ).toBe(false);
    expect(await eligibleOn(db, 'school', 'student', '2026-10-28')).toBe(true);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { dojoId: 'school', studentId: { in: ['student'] } },
      }),
    );
  });
});
