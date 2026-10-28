import { ClassException, ClassVacation, Prisma } from '@prisma/client';
import {
  calendarChanges,
  isSessionSuspended,
  nextCalendarClass,
  sessionOverride,
} from './class-calendar';

describe('school calendar recesses', () => {
  const db = {
    classException: { findMany: jest.fn(), findFirst: jest.fn() },
    classVacation: { findMany: jest.fn(), findFirst: jest.fn() },
  };
  const client = db as unknown as Prisma.TransactionClient;
  const slot = {
    id: 'class',
    dojoId: 'school',
    weekday: 1,
    name: 'Adultos',
    startTime: '18:00',
    endTime: '19:00',
  };
  const vacation = (data: Partial<ClassVacation> = {}): ClassVacation => ({
    id: 'vacation',
    dojoId: 'school',
    startDate: new Date('2026-12-20'),
    endDate: new Date('2027-01-10'),
    note: 'Vacaciones',
    version: 'version',
    cancelledFrom: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...data,
  });
  const exception = (data: Partial<ClassException> = {}): ClassException => ({
    resourceReplacement: false,
    resourceNote: null,
    resourceManaged: false,
    resourceInstructorName: null,
    resourceSpaceName: null,
    resourceEndTime: null,
    id: 'manual',
    dojoId: 'school',
    slotId: 'class',
    date: new Date('2026-12-21'),
    status: 'CHANGED',
    startTime: '17:00',
    endTime: '18:00',
    replacementName: 'Instructor',
    note: 'Horario especial',
    active: true,
    updatedAt: new Date(),
    ...data,
  });

  beforeEach(() => {
    jest.resetAllMocks();
    db.classException.findMany.mockResolvedValue([]);
    db.classException.findFirst.mockResolvedValue(null);
    db.classVacation.findMany.mockResolvedValue([]);
    db.classVacation.findFirst.mockResolvedValue(null);
  });

  it('does not query the database for an empty school set', async () => {
    await expect(
      calendarChanges(client, [], '2026-12-20', '2027-01-10'),
    ).resolves.toEqual([]);
    expect(db.classVacation.findMany).not.toHaveBeenCalled();
  });

  it('includes both period bounds and clips synthetic days to the requested window', async () => {
    db.classVacation.findMany.mockResolvedValue([vacation()]);
    const full = await calendarChanges(
      client,
      ['school'],
      '2026-12-19',
      '2027-01-11',
    );
    expect(full).toHaveLength(22);
    expect(full[0]).toMatchObject({
      vacationId: 'vacation',
      slotId: '',
      status: 'CANCELLED',
      date: new Date('2026-12-20'),
    });
    expect(full.at(-1)?.date).toEqual(new Date('2027-01-10'));
    const clipped = await calendarChanges(
      client,
      ['school'],
      '2026-12-25',
      '2026-12-26',
    );
    expect(clipped.map((c) => c.date.toISOString().slice(0, 10))).toEqual([
      '2026-12-25',
      '2026-12-26',
    ]);
  });

  it('supports one-day periods', async () => {
    db.classVacation.findMany.mockResolvedValue([
      vacation({ endDate: new Date('2026-12-20') }),
    ]);
    const changes = await calendarChanges(
      client,
      ['school'],
      '2026-12-20',
      '2026-12-20',
    );
    expect(changes).toHaveLength(1);
  });

  it('retains days before withdrawal and restores classes from the withdrawal date', async () => {
    db.classVacation.findMany.mockResolvedValue([
      vacation({ cancelledFrom: new Date('2026-12-23') }),
    ]);
    const changes = await calendarChanges(
      client,
      ['school'],
      '2026-12-20',
      '2027-01-10',
    );
    expect(changes.map((c) => c.date.toISOString().slice(0, 10))).toEqual([
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
    ]);
    expect(sessionOverride(slot, '2026-12-21', changes)).toBeNull();
    expect(sessionOverride(slot, '2026-12-23', changes)).toEqual(slot);
  });

  it('withdrawal before a future period starts leaves no effective suspension', async () => {
    db.classVacation.findMany.mockResolvedValue([
      vacation({ cancelledFrom: new Date('2026-10-26') }),
    ]);
    await expect(
      calendarChanges(client, ['school'], '2026-12-20', '2027-01-10'),
    ).resolves.toEqual([]);
  });

  it('keeps manual changes independent and restores them when the vacation no longer covers that date', async () => {
    const manual = exception();
    db.classException.findMany.mockResolvedValue([manual]);
    db.classVacation.findMany.mockResolvedValue([vacation()]);
    const suspended = await calendarChanges(
      client,
      ['school'],
      '2026-12-21',
      '2026-12-21',
    );
    expect(suspended[0]).toEqual(manual);
    expect(sessionOverride(slot, '2026-12-21', suspended)).toBeNull();
    db.classVacation.findMany.mockResolvedValue([
      vacation({ cancelledFrom: new Date('2026-12-21') }),
    ]);
    const restored = await calendarChanges(
      client,
      ['school'],
      '2026-12-21',
      '2026-12-21',
    );
    expect(restored).toEqual([manual]);
    expect(sessionOverride(slot, '2026-12-21', restored)).toMatchObject({
      startTime: '17:00',
      endTime: '18:00',
      calendarNote: 'Horario especial · Reemplazo: Instructor',
    });
  });

  it('withdrawing one overlapping vacation does not restore a day covered by another', async () => {
    db.classVacation.findMany.mockResolvedValue([
      vacation({ cancelledFrom: new Date('2026-12-21') }),
      vacation({
        id: 'other',
        startDate: new Date('2026-12-21'),
        endDate: new Date('2026-12-21'),
      }),
    ]);
    const changes = await calendarChanges(
      client,
      ['school'],
      '2026-12-21',
      '2026-12-21',
    );
    expect(changes).toHaveLength(1);
    expect(changes[0].vacationId).toBe('other');
    expect(sessionOverride(slot, '2026-12-21', changes)).toBeNull();
  });

  it('a recess in another school does not suspend this school', async () => {
    db.classVacation.findMany.mockResolvedValue([
      vacation({ dojoId: 'other-school' }),
    ]);
    const changes = await calendarChanges(
      client,
      ['school', 'other-school'],
      '2026-12-21',
      '2026-12-21',
    );
    expect(sessionOverride(slot, '2026-12-21', changes)).toEqual(slot);
  });

  it('finds the next class after a recess lasting more than a month', async () => {
    db.classVacation.findMany.mockResolvedValue([
      vacation({
        startDate: new Date('2026-10-26'),
        endDate: new Date('2026-12-20'),
      }),
    ]);
    const changes = await calendarChanges(
      client,
      ['school'],
      '2026-10-26',
      '2027-10-27',
    );
    expect(
      nextCalendarClass([slot], changes, new Date('2026-10-26T15:00:00Z')),
    ).toMatchObject({ date: '2026-12-21', slot: { id: 'class' } });
  });

  it('returns null when all dates in the supported horizon are suspended', async () => {
    db.classVacation.findMany.mockResolvedValue([
      vacation({
        startDate: new Date('2026-10-26'),
        endDate: new Date('2027-11-30'),
      }),
    ]);
    const changes = await calendarChanges(
      client,
      ['school'],
      '2026-10-26',
      '2027-10-27',
    );
    expect(
      nextCalendarClass([slot], changes, new Date('2026-10-26T15:00:00Z')),
    ).toBeNull();
  });

  it('preserves cancellation priority and can still show a manual replacement', () => {
    const manual = exception({ status: 'CANCELLED' });
    expect(sessionOverride(slot, '2026-12-21', [manual])).toBeNull();
    expect(
      sessionOverride(slot, '2026-12-21', [
        exception({ startTime: null, endTime: null, replacementName: null }),
      ]),
    ).toMatchObject({
      startTime: '18:00',
      endTime: '19:00',
      calendarNote: 'Horario especial',
    });
  });

  it('uses the shared direct check for a manual cancellation before looking for periods', async () => {
    db.classException.findFirst.mockResolvedValue(
      exception({ status: 'CANCELLED' }),
    );
    await expect(
      isSessionSuspended(client, 'school', new Date('2026-12-21'), 'class'),
    ).resolves.toBe(true);
    expect(db.classVacation.findFirst).not.toHaveBeenCalled();
  });

  it('uses the shared direct check for vacation coverage and its exclusive withdrawal bound', async () => {
    db.classVacation.findFirst.mockResolvedValue(vacation());
    const date = new Date('2026-12-21');
    await expect(
      isSessionSuspended(client, 'school', date, 'class'),
    ).resolves.toBe(true);
    expect(db.classVacation.findFirst).toHaveBeenCalledWith({
      where: {
        dojoId: 'school',
        startDate: { lte: date },
        endDate: { gte: date },
        OR: [{ cancelledFrom: null }, { cancelledFrom: { gt: date } }],
      },
    });
    db.classVacation.findFirst.mockResolvedValue(null);
    await expect(
      isSessionSuspended(client, 'school', date, 'class'),
    ).resolves.toBe(false);
  });
});
