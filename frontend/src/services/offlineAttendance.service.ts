import {
  savePreparedAttendanceDay, saveScheduleCache,
  type PreparedAttendanceDay,
} from '../platform/attendanceDraft';
import { slotsForDate } from '../platform/schedule';
import { getAttendanceForDate } from './professor.service';
import { getClassPlan } from './lessonPlans.service';
import { getDojoSchedule } from './schedule.service';
import { prepareAttendanceShell } from '../platform/offlineShell';

/** Downloads through the same authorized read endpoints used by attendance. Never creates drafts. */
export async function prepareAttendanceDay(dojoId: string, date: string): Promise<PreparedAttendanceDay> {
  const slots = await getDojoSchedule(dojoId);
  const slotIds = ['', ...slotsForDate(slots, date).map(slot => slot.id)];
  const sessions = await Promise.all(slotIds.map(async slotId => {
    const [items, classPlan] = await Promise.all([
      getAttendanceForDate(dojoId, date, slotId),
      getClassPlan(dojoId, date, slotId),
    ]);
    return { dojoId, date, slotId, items, classPlan, savedAt: '' };
  }));
  const savedAt = new Date().toISOString();
  await prepareAttendanceShell(dojoId);
  const day: PreparedAttendanceDay = {
    dojoId, date, slots, savedAt,
    sessions: sessions.map(session => ({ ...session, savedAt })),
  };
  await saveScheduleCache(dojoId, slots);
  await savePreparedAttendanceDay(day);
  return day;
}
