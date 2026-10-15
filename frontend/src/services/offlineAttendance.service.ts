import { getClassClosure } from './classClosure.service';
import { closureCacheKey } from '../platform/classClosureDraft';
import { writeOperation } from '../platform/operationsStorage';
import { refreshOperationSchools } from './operationSchools.service';
import { currentOperationActor } from './operationSession';
import {
  savePreparedAttendanceDay, saveScheduleCache,
  type PreparedAttendanceDay,
} from '../platform/attendanceDraft';
import { slotsForDate } from '../platform/schedule';
import { getAttendanceForDate } from './professor.service';
import { getClassPlan } from './lessonPlans.service';
import { getDojoSchedule } from './schedule.service';
import { prepareAttendanceShell, prepareSyncCenterShell } from '../platform/offlineShell';

/** Downloads through the same authorized read endpoints used by attendance. Never creates drafts. */
export async function prepareAttendanceDay(dojoId: string, date: string, actorId?: string): Promise<PreparedAttendanceDay> {
  if (actorId) {
    const schools = await refreshOperationSchools(actorId);
    if (!schools.some(school => school.id === dojoId)) throw new Error('No tienes acceso de instructor a esta escuela.');
  }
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
  const closures = actorId ? await Promise.all(slotIds.map(async slotId => ({ slotId, value: await getClassClosure(dojoId, date, slotId) }))) : [];
  // Load the center bundle before collecting static assets for offline reopening.
  await import('../pages/SyncCenterPage');
  await prepareAttendanceShell(dojoId);
  await prepareSyncCenterShell();
  if (actorId && currentOperationActor() !== actorId) throw new Error('La cuenta cambió. Vuelve a preparar la jornada con la misma cuenta.');
  for (const { slotId, value } of closures) await writeOperation(closureCacheKey(actorId!, dojoId, date, slotId), value);
  const day: PreparedAttendanceDay = {
    dojoId, date, slots, savedAt,
    sessions: sessions.map(session => ({ ...session, savedAt })),
  };
  await saveScheduleCache(dojoId, slots);
  await savePreparedAttendanceDay(day);
  if (actorId) await writeOperation(`prepared_operation_day:${actorId}:${dojoId}:${date}`, { dojoId, date, savedAt, sessions: day.sessions.map(session => ({ slotId: session.slotId, total: session.items.length, makeups: session.items.filter(row => row.makeup).length, planTitle: session.classPlan?.plan?.title ?? null })) });
  return day;
}
