export type SessionRef = { date: Date; slotId: string };
export type PresenceRow = SessionRef & { userId: string };

export type StudentAttendance = {
  attended: number;
  total: number;
  percentage: number;
  lastPresentAt: Date | null;
};

/**
 * A session is one class on one day: (date, slotId). slotId "" is a day-wide list without schedule.
 *
 * A student's total counts only sessions of the classes they have attended at least once, so a kid
 * who comes to the Tuesday/Thursday children's class is not measured against the adults' sessions.
 * Students with no presence yet are measured against every session.
 */
export function summarizeAttendance(
  sessions: SessionRef[],
  presentRows: PresenceRow[],
) {
  const sessionsBySlot = new Map<string, Set<string>>();
  for (const s of sessions) {
    let days = sessionsBySlot.get(s.slotId);
    if (!days) {
      days = new Set();
      sessionsBySlot.set(s.slotId, days);
    }
    days.add(dayKey(s.date));
  }
  let totalSessions = 0;
  for (const days of sessionsBySlot.values()) totalSessions += days.size;

  const perUser = new Map<
    string,
    { slots: Set<string>; attended: number; last: Date | null }
  >();
  for (const row of presentRows) {
    let acc = perUser.get(row.userId);
    if (!acc) {
      acc = { slots: new Set(), attended: 0, last: null };
      perUser.set(row.userId, acc);
    }
    acc.slots.add(row.slotId);
    acc.attended += 1;
    if (!acc.last || row.date > acc.last) acc.last = row.date;
  }

  const byUser = new Map<string, StudentAttendance>();
  for (const [userId, acc] of perUser) {
    let total = 0;
    for (const slot of acc.slots) total += sessionsBySlot.get(slot)?.size ?? 0;
    total = Math.max(total, acc.attended);
    byUser.set(userId, {
      attended: acc.attended,
      total,
      percentage: total ? Math.round((acc.attended / total) * 100) : 0,
      lastPresentAt: acc.last,
    });
  }

  return {
    totalSessions,
    byUser,
    forUser(userId: string): StudentAttendance {
      return (
        byUser.get(userId) ?? {
          attended: 0,
          total: totalSessions,
          percentage: 0,
          lastPresentAt: null,
        }
      );
    },
  };
}

function dayKey(date: Date) {
  return date.toISOString().slice(0, 10);
}
