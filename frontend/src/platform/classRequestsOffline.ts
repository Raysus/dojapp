import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import type { ClassRequest, ClassRequestInput } from '../services/classRequests.service';
import type { CachedClassSlot } from './attendanceDraft';

export const CLASS_REQUESTS_CHANGED = 'dojirapp:class-requests-changed';
export type ClassRequestTarget = { dojoId: string; dojoName: string; studentId: string; name: string; slots: CachedClassSlot[] };
export type QueuedClassRequest = { id: string; actorId: string; dojoId: string; studentId: string; input: ClassRequestInput;
  createdAt: string; attemptedAt?: string; error?: string; blocked?: boolean };
const prefix = (actorId: string) => `class_request_queue:${actorId}:`;
const queueKey = (item: Pick<QueuedClassRequest, 'actorId' | 'id'>) => `${prefix(item.actorId)}${item.id}`;
const cacheKey = (actorId: string, dojoId: string, studentId: string) => `class_request_cache:${actorId}:${dojoId}:${studentId}`;
const targetsKey = (actorId: string) => `class_request_targets:${actorId}`;
const changed = () => window.dispatchEvent(new Event(CLASS_REQUESTS_CHANGED));
async function read<T>(key: string): Promise<T | null> {
  const raw = Capacitor.isNativePlatform() ? (await Preferences.get({ key })).value : localStorage.getItem(key);
  try { return raw ? JSON.parse(raw) as T : null; } catch { return null; }
}
async function write(key: string, value: unknown) {
  const text = JSON.stringify(value);
  if (Capacitor.isNativePlatform()) await Preferences.set({ key, value: text }); else localStorage.setItem(key, text);
  changed();
}
export async function loadClassRequestsCache(actorId: string, dojoId: string, studentId: string) {
  const cache = await read<{ items: ClassRequest[]; savedAt: string }>(cacheKey(actorId, dojoId, studentId));
  return cache && Array.isArray(cache.items) ? { ...cache, items: cache.items.filter(row => row?.studentId === studentId && typeof row.id === 'string' && typeof row.date === 'string' && typeof row.reason === 'string') } : null;
}
export async function saveClassRequestsCache(actorId: string, dojoId: string, studentId: string, items: ClassRequest[]) {
  await write(cacheKey(actorId, dojoId, studentId), { items, savedAt: new Date().toISOString() });
}
export async function rememberClassRequest(actorId: string, dojoId: string, studentId: string, notice: ClassRequest) {
  const previous = await loadClassRequestsCache(actorId, dojoId, studentId);
  await saveClassRequestsCache(actorId, dojoId, studentId, [notice, ...(previous?.items ?? []).filter(row => row.id !== notice.id)].slice(0, 60));
}
export async function saveClassRequestTargets(actorId: string, items: ClassRequestTarget[], preparedAt?: string) {
  const previous = await loadClassRequestTargets(actorId);
  // Keep only names and schedules needed by this screen, never the rest of the family dashboard.
  await write(targetsKey(actorId), { savedAt: new Date().toISOString(), preparedAt: preparedAt ?? previous?.preparedAt, items: items.map(item => ({ ...item,
    slots: item.slots.map(({ id, name, weekday, startTime, endTime }) => ({ id, name, weekday, startTime, endTime })),
  })) });
}
export async function loadClassRequestTargets(actorId: string) {
  const cache = await read<{ items: ClassRequestTarget[]; savedAt: string; preparedAt?: string }>(targetsKey(actorId));
  return cache && Array.isArray(cache.items) ? { ...cache, items: cache.items.filter(item => item && typeof item.dojoId === 'string' && typeof item.studentId === 'string' && typeof item.name === 'string' && Array.isArray(item.slots)) } : null;
}
export async function listQueuedClassRequests(actorId: string): Promise<QueuedClassRequest[]> {
  const keys = Capacitor.isNativePlatform() ? (await Preferences.keys()).keys : Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '');
  const items = await Promise.all(keys.filter(key => key.startsWith(prefix(actorId))).map(key => read<QueuedClassRequest>(key)));
  return items.filter((item): item is QueuedClassRequest => Boolean(item && item.actorId === actorId && item.id && item.input?.clientRequestId === item.id && item.input.studentId === item.studentId && typeof item.input.date === 'string' && typeof item.input.reason === 'string'))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}
export async function enqueueClassRequest(actorId: string, dojoId: string, studentId: string, input: ClassRequestInput) {
  const current = await listQueuedClassRequests(actorId);
  if (current.some(item => item.dojoId === dojoId && item.studentId === studentId && item.input.date === input.date && (item.input.slotId ?? '') === (input.slotId ?? ''))) throw new Error('Ya hay un aviso pendiente para este alumno y sesión.');
  const id = crypto.randomUUID();
  const item: QueuedClassRequest = { id, actorId, dojoId, studentId, input: { ...input, studentId, clientRequestId: id }, createdAt: new Date().toISOString() };
  await write(queueKey(item), item);
  return item;
}
export async function updateQueuedClassRequest(item: QueuedClassRequest, patch: Partial<Pick<QueuedClassRequest, 'attemptedAt' | 'error' | 'blocked'>>) {
  const current = await read<QueuedClassRequest>(queueKey(item));
  if (current?.id === item.id && current.actorId === item.actorId) await write(queueKey(item), { ...current, ...patch });
}
export async function removeQueuedClassRequest(item: QueuedClassRequest) {
  const key = queueKey(item);
  if (Capacitor.isNativePlatform()) await Preferences.remove({ key }); else localStorage.removeItem(key);
  changed();
}
