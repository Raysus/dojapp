import { clearAttendanceDraft, clearSyncedAttendanceDraft, listPendingAttendanceDrafts, loadAttendanceDraft, rememberSyncedAttendance, rebaseAttendanceDraft, replaceAttendanceDraft, type AttendanceDraft, type AttendanceDraftItem } from '../platform/attendanceDraft';
import { reviewAttendance, type AttendanceReview } from '../platform/attendanceConflict';
import { attendanceSyncKey, writeOperation } from '../platform/operationsStorage';
import { isDemoBlock } from '../platform/demo';
import { getAttendanceForDate, markAttendance } from './professor.service';
import { currentOperationActor, operationToken } from './operationSession';
import { apiErrorMessage } from '../utils/apiError';

export type AttendanceSyncResult = { accepted: AttendanceDraft[]; conflict?: { draft: AttendanceDraft; review: AttendanceReview }; demoReadOnly?: boolean; error?: string };
const running = new Map<string, Promise<AttendanceSyncResult>>();
export function syncAttendanceDrafts(actorId: string, dojoId: string): Promise<AttendanceSyncResult> {
  const key = `${actorId}:${dojoId}`;
  const active = running.get(key);
  if (active) return active;
  const work = async (): Promise<AttendanceSyncResult> => {
    const result: AttendanceSyncResult = { accepted: [] };
    const journal = async (draft: AttendanceDraft, state: 'received' | 'conflict' | 'error', message?: string) => {
      await writeOperation(attendanceSyncKey(actorId, dojoId, draft.date, draft.slotId), { dojoId, date: draft.date, slotId: draft.slotId ?? '', state, message, at: new Date().toISOString() });
    };
    const queued = await listPendingAttendanceDrafts(dojoId);
    for (const queuedDraft of queued) {
      for (let attempt = 0; attempt < 2; attempt++) {
        let latest = await loadAttendanceDraft(dojoId, queuedDraft.date, queuedDraft.slotId);
        if (!latest?.pendingSync || !latest.items.length) break;
        try {
          if (currentOperationActor() !== actorId) return result;
          const reconcile = async () => {
            const remote = await getAttendanceForDate(dojoId, latest!.date, latest!.slotId);
            if (currentOperationActor() !== actorId) return false;
            const review = reviewAttendance(latest!.items, remote);
            if (review.conflicts.length) {
              result.conflict = { draft: latest!, review };
              await journal(latest!, 'conflict', 'Hay cambios de otro dispositivo que necesitan revisión.');
              return false;
            }
            const next = { ...latest!, items: review.items };
            if (!await replaceAttendanceDraft(latest!, next)) return false;
            latest = next;
            return true;
          };
          if (latest.items.some(row => row.version === undefined) && !await reconcile()) return result;
          const upload = latest;
          let confirmed: AttendanceDraftItem[];
          try {
            const token = await operationToken(actorId);
            const rows = await markAttendance(dojoId, upload.items.map(row => ({ userId: row.userId, present: row.present, late: row.late, date: upload.date, slotId: upload.slotId ?? '', expectedVersion: row.version ?? null })), token);
            const byId = new Map(rows.map(row => [row.userId, row]));
            confirmed = upload.items.map(row => {
              const received = byId.get(row.userId);
              return received ? { ...row, version: received.version, baseline: { present: received.present, late: received.late } } : row;
            });
          } catch (err) {
            const response = (err as { response?: { status?: number; data?: unknown } }).response;
            if (response?.status === 409) { if (!await reconcile()) return result; continue; }
            if (response?.status === 403 && isDemoBlock(response.data)) {
              await clearAttendanceDraft(dojoId, latest.date, latest.slotId);
              result.demoReadOnly = true;
              await journal(latest, 'error', 'La escuela de ejemplo no admite cambios. Se descartó el borrador local.');
              break;
            }
            throw err;
          }
          await rememberSyncedAttendance({ ...upload, items: confirmed });
          await rebaseAttendanceDraft(upload, confirmed);
          if (!await clearSyncedAttendanceDraft(upload)) continue;
          result.accepted.push({ ...upload, items: confirmed });
          await journal(upload, 'received');
          break;
        } catch (err) {
          result.error = apiErrorMessage(err) ?? 'No se pudo sincronizar toda la asistencia pendiente. Se conservaron los borradores.';
          await journal(latest, 'error', result.error).catch(() => undefined);
          return result;
        }
      }
    }
    return result;
  };
  const task = (async () => {
    if (navigator.locks) return await navigator.locks.request(`dojirapp:attendance:${dojoId}`, async () => await work());
    return await work();
  })()
    .finally(() => { if (running.get(key) === task) running.delete(key); });
  running.set(key, task);
  return task;
}
