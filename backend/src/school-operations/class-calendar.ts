import { ClassException, Prisma } from '@prisma/client';
export type CalendarException = ClassException & { vacationId?: string };
export async function calendarChanges(
  prisma: Prisma.TransactionClient,
  dojoIds: string[],
  from: string,
  until: string,
) {
  if (!dojoIds.length) return [];
  const start = new Date(from),
    end = new Date(until);
  const [exceptions, vacations] = await Promise.all([
    prisma.classException.findMany({
      where: {
        dojoId: { in: dojoIds },
        active: true,
        date: { gte: start, lte: end },
      },
    }),
    prisma.classVacation.findMany({
      where: {
        dojoId: { in: dojoIds },
        startDate: { lte: end },
        endDate: { gte: start },
        OR: [{ cancelledFrom: null }, { cancelledFrom: { gt: start } }],
      },
    }),
  ]);
  const result: CalendarException[] = exceptions.map((row) => ({
    ...row,
    replacementName: row.resourceReplacement
      ? row.resourceInstructorName
      : row.replacementName,
    endTime: row.endTime ?? row.resourceEndTime,
    note: [
      row.note,
      row.resourceNote,
      !row.resourceReplacement && row.resourceInstructorName
        ? 'Instructor: ' + row.resourceInstructorName
        : null,
      row.resourceSpaceName ? 'Espacio: ' + row.resourceSpaceName : '',
    ]
      .filter(Boolean)
      .join(' · '),
  }));
  for (const vacation of vacations) {
    const last = Math.min(
      end.getTime(),
      vacation.endDate.getTime(),
      vacation.cancelledFrom
        ? vacation.cancelledFrom.getTime() - 86400000
        : Infinity,
    );
    for (
      let day = Math.max(start.getTime(), vacation.startDate.getTime());
      day <= last;
      day += 86400000
    ) {
      const date = new Date(day);
      result.push({
        id: `vacation:${vacation.id}:${date.toISOString().slice(0, 10)}`,
        dojoId: vacation.dojoId,
        slotId: '',
        date,
        status: 'CANCELLED',
        note: vacation.note,
        startTime: null,
        endTime: null,
        replacementName: null,
        active: true,
        updatedAt: vacation.updatedAt,
        vacationId: vacation.id,
        resourceReplacement: false,
        resourceNote: null,
        resourceManaged: false,
        resourceInstructorName: null,
        resourceSpaceName: null,
        resourceEndTime: null,
      });
    }
  }
  return result;
}

/** Covers both one-day overrides and school-wide recesses, including retained history. */
export async function isSessionSuspended(
  prisma: Prisma.TransactionClient,
  dojoId: string,
  date: Date,
  slotId: string,
) {
  const cancelled = await prisma.classException.findFirst({
    where: {
      dojoId,
      date,
      active: true,
      status: 'CANCELLED',
      slotId: { in: ['', slotId] },
    },
  });
  if (cancelled) return true;
  return !!(await prisma.classVacation.findFirst({
    where: {
      dojoId,
      startDate: { lte: date },
      endDate: { gte: date },
      OR: [{ cancelledFrom: null }, { cancelledFrom: { gt: date } }],
    },
  }));
}
export function sessionOverride<
  T extends {
    id: string;
    dojoId: string;
    startTime: string;
    endTime?: string | null;
    name: string;
  },
>(
  slot: T,
  date: string,
  changes: ClassException[],
): (T & { calendarNote?: string }) | null {
  const rows = changes.filter(
    (c) =>
      c.dojoId === slot.dojoId && c.date.toISOString().slice(0, 10) === date,
  );
  if (
    rows.some(
      (c) => c.status === 'CANCELLED' && (!c.slotId || c.slotId === slot.id),
    )
  )
    return null;
  const change = rows.find(
    (c) => c.slotId === slot.id && c.status === 'CHANGED',
  );
  return change
    ? {
        ...slot,
        startTime: change.startTime ?? slot.startTime,
        endTime: change.endTime ?? slot.endTime,
        calendarNote: [
          change.note,
          change.replacementName ? `Reemplazo: ${change.replacementName}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      }
    : slot;
}

import { nowInChile } from '../schedule/schedule.util';
export function nextCalendarClass<
  T extends {
    id: string;
    dojoId: string;
    weekday: number;
    startTime: string;
    endTime?: string | null;
    name: string;
  },
>(
  slots: T[],
  changes: ClassException[],
  now = new Date(),
  eligible: (slot: T, date: string) => boolean = () => true,
) {
  const today = nowInChile(now);
  for (let offset = 0; offset <= 366; offset++) {
    const day = new Date(new Date(today.date).getTime() + offset * 86400000),
      date = day.toISOString().slice(0, 10);
    const slot = slots
      .filter((s) => s.weekday === (day.getUTCDay() || 7) && eligible(s, date))
      .map((s) => sessionOverride(s, date, changes))
      .filter(
        (s): s is NonNullable<typeof s> =>
          !!s && (offset > 0 || s.startTime > today.time),
      )
      .sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
    if (slot) return { slot, date };
  }
  return null;
}
