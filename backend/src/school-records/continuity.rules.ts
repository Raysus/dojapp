import { Prisma, StudentContinuityKind } from '@prisma/client';

export type ContinuityEvent = {
  id: string;
  kind: StudentContinuityKind;
  sequence: number;
  startDate: Date;
  endDate: Date | null;
  cancelledFrom: Date | null;
};
export type StudentOperationalState = 'ACTIVE' | 'PAUSED' | 'WITHDRAWN';
const day = (date: Date) => date.toISOString().slice(0, 10);

/** Operational history never deletes recorded attendance. */
export function studentStateOn(
  events: readonly ContinuityEvent[],
  date: string,
): StudentOperationalState {
  const transitions = events
    .filter((event) => event.kind !== 'PAUSE' && day(event.startDate) <= date)
    .sort(
      (a, b) =>
        day(a.startDate).localeCompare(day(b.startDate)) ||
        a.sequence - b.sequence,
    );
  if (transitions.at(-1)?.kind === 'WITHDRAWAL') return 'WITHDRAWN';
  const paused = events.some(
    (event) =>
      event.kind === 'PAUSE' &&
      day(event.startDate) <= date &&
      event.endDate !== null &&
      day(event.endDate) >= date &&
      (!event.cancelledFrom || day(event.cancelledFrom) > date),
  );
  return paused ? 'PAUSED' : 'ACTIVE';
}

export async function loadContinuityEvents(
  db: Prisma.TransactionClient,
  dojoId: string,
  studentIds: string[],
) {
  if (!studentIds.length) return new Map<string, ContinuityEvent[]>();
  const records = await db.studentContinuityRecord.findMany({
    where: { dojoId, studentId: { in: studentIds } },
    select: {
      studentId: true,
      events: {
        orderBy: { sequence: 'asc' },
        select: {
          id: true,
          kind: true,
          sequence: true,
          startDate: true,
          endDate: true,
          cancelledFrom: true,
        },
      },
    },
  });
  return new Map(records.map((record) => [record.studentId, record.events]));
}

/** Call within the same school lock as attendance writes. */
export async function eligibleOn(
  db: Prisma.TransactionClient,
  dojoId: string,
  studentId: string,
  date: string | Date,
) {
  const events = await loadContinuityEvents(db, dojoId, [studentId]);
  return (
    studentStateOn(
      events.get(studentId) ?? [],
      typeof date === 'string' ? date : day(date),
    ) === 'ACTIVE'
  );
}

/** Date-only exclusions for inactivation clocks; a return resumes the previous evidence. */
export function nonTrainingDates(
  events: readonly ContinuityEvent[],
  from: string,
  until: string,
): Set<string> {
  const result = new Set<string>();
  const first = Date.parse(from),
    last = Date.parse(until);
  const add = (start: Date, end: Date | null) => {
    const limit = Math.min(last, end?.getTime() ?? last);
    for (
      let at = Math.max(first, start.getTime());
      at < limit;
      at += 86400000
    ) {
      result.add(day(new Date(at)));
    }
  };
  for (const event of events) {
    if (event.kind !== 'PAUSE' || !event.endDate) continue;
    const end = new Date(
      Math.min(
        event.endDate.getTime() + 86400000,
        event.cancelledFrom?.getTime() ?? Infinity,
      ),
    );
    add(event.startDate, end);
  }
  const transitions = events
    .filter((event) => event.kind !== 'PAUSE')
    .sort(
      (a, b) =>
        day(a.startDate).localeCompare(day(b.startDate)) ||
        a.sequence - b.sequence,
    );
  let withdrawn: Date | null = null;
  for (const event of transitions) {
    if (event.kind === 'WITHDRAWAL') withdrawn ??= event.startDate;
    else if (withdrawn) {
      add(withdrawn, event.startDate);
      withdrawn = null;
    }
  }
  if (withdrawn) add(withdrawn, null);
  return result;
}
