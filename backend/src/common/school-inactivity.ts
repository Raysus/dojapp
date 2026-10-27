import {
  loadContinuityEvents,
  nonTrainingDates,
  studentStateOn,
} from '../school-records/continuity.rules';
import { Prisma } from '@prisma/client';
import { nowInChile } from '../schedule/schedule.util';
import { calendarChanges } from '../school-operations/class-calendar';
import {
  attendanceDay,
  classifyFollowUp,
} from '../follow-ups/follow-ups.rules';

/** The same school-closure rule for statistics and the follow-up worklist. */
export async function schoolInactivity(
  db: Prisma.TransactionClient,
  dojoId: string,
  memberships: Array<{ userId: string; createdAt: Date }>,
  sessions: Array<{ date: Date }>,
  presentRows: Array<{ userId: string; date: Date }>,
  now = new Date(),
) {
  if (!memberships.length)
    return new Map<string, ReturnType<typeof classifyFollowUp>>();
  const today = nowInChile(now).date;
  const trackedDates = sessions
    .map((row) => attendanceDay(row.date))
    .filter((date) => date <= today)
    .sort();
  const trackingSince = trackedDates[0] ? new Date(trackedDates[0]) : null;
  const lastByUser = new Map<string, Date>();
  for (const row of presentRows) {
    if (attendanceDay(row.date) > today) continue;
    const last = lastByUser.get(row.userId);
    if (!last || row.date > last) lastByUser.set(row.userId, row.date);
  }
  const from = [
    today,
    ...memberships.map((member) => nowInChile(member.createdAt).date),
    ...trackedDates.slice(0, 1),
    ...[...lastByUser.values()].map(attendanceDay),
  ].sort()[0];
  const continuity = await loadContinuityEvents(
    db,
    dojoId,
    memberships.map((member) => member.userId),
  );
  const changes = await calendarChanges(db, [dojoId], from, today);
  const closedDates = new Set(
    changes
      .filter((change) => change.status === 'CANCELLED' && !change.slotId)
      .map((change) => attendanceDay(change.date)),
  );
  return new Map(
    memberships.map((member) => {
      const lastPresentAt = lastByUser.get(member.userId) ?? null;
      const events = continuity.get(member.userId) ?? [];
      const individualClosed = new Set([
        ...closedDates,
        ...nonTrainingDates(events, from, today),
      ]);
      const state = studentStateOn(events, today);
      const rule = classifyFollowUp(
        {
          joinedAt: member.createdAt,
          joinedDate: [
            nowInChile(member.createdAt).date,
            ...(lastPresentAt ? [attendanceDay(lastPresentAt)] : []),
          ].sort()[0],
          lastPresentAt,
          trackingSince,
          presentLast14: 0,
          lastContactAt: null,
          closedDates: individualClosed,
        },
        now,
      );
      return [
        member.userId,
        state === 'ACTIVE'
          ? rule
          : { ...rule, kind: null, atRisk: false, inactive: false },
      ];
    }),
  );
}
