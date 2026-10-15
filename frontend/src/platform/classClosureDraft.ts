import { operationKeys, readOperation, writeOperation, removeOperation, operationLock } from './operationsStorage';
import type { ClosureInput, ClosureView } from '../services/classClosure.service';

export type ClosureDraft = { actorId: string; dojoId: string; input: ClosureInput; updatedAt: string; error?: string };
export const closureDraftKey = (actorId: string, dojoId: string, date: string, slotId = '') => `closure_draft:${actorId}:${dojoId}:${date}:${slotId}`;
export const closureCacheKey = (actorId: string, dojoId: string, date: string, slotId = '') => `closure_cache:${actorId}:${dojoId}:${date}:${slotId}`;
export const loadClosureCache = (actorId: string, dojoId: string, date: string, slotId = '') => readOperation<ClosureView>(closureCacheKey(actorId, dojoId, date, slotId));
export const loadClosureDraft = (actorId: string, dojoId: string, date: string, slotId = '') => readOperation<ClosureDraft>(closureDraftKey(actorId, dojoId, date, slotId));
export const saveClosureDraft = (draft: ClosureDraft) => {
  const key = closureDraftKey(draft.actorId, draft.dojoId, draft.input.date, draft.input.slotId);
  return operationLock(key, () => writeOperation(key, draft));
};
export async function clearAcceptedClosureDraft(draft: ClosureDraft) {
  const key = closureDraftKey(draft.actorId, draft.dojoId, draft.input.date, draft.input.slotId);
  return operationLock(key, async () => {
    if (JSON.stringify(await readOperation<ClosureDraft>(key)) !== JSON.stringify(draft)) return false;
    await removeOperation(key);
    return true;
  });
}
export async function listClosureDrafts(actorId: string) {
  const rows = await Promise.all((await operationKeys(`closure_draft:${actorId}:`)).map(key => readOperation<ClosureDraft>(key)));
  return rows.filter((row): row is ClosureDraft => !!row && row.actorId === actorId && typeof row.dojoId === 'string' && !!row.input?.date && typeof row.input.worked === 'string');
}
