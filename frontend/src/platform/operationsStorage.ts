import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';

export const OPERATIONS_CHANGED = 'dojirapp:operations-changed';
const writes = new Map<string, Promise<unknown>>();
export function operationLock<T>(key: string, work: () => Promise<T>): Promise<T> {
  const previous = writes.get(key) ?? Promise.resolve();
  const task = previous.catch(() => undefined).then(async () => {
    if (navigator.locks) return await navigator.locks.request(`dojirapp:operation:${key}`, async () => await work());
    return await work();
  });
  writes.set(key, task);
  void task.finally(() => { if (writes.get(key) === task) writes.delete(key); }).catch(() => undefined);
  return task;
}
export async function readOperation<T>(key: string): Promise<T | null> {
  const raw = Capacitor.isNativePlatform() ? (await Preferences.get({ key })).value : localStorage.getItem(key);
  try { return raw ? JSON.parse(raw) as T : null; } catch { return null; }
}
export async function writeOperation(key: string, value: unknown) {
  const raw = JSON.stringify(value);
  if (Capacitor.isNativePlatform()) await Preferences.set({ key, value: raw }); else localStorage.setItem(key, raw);
  window.dispatchEvent(new Event(OPERATIONS_CHANGED));
}
export async function removeOperation(key: string) {
  if (Capacitor.isNativePlatform()) await Preferences.remove({ key }); else localStorage.removeItem(key);
  window.dispatchEvent(new Event(OPERATIONS_CHANGED));
}
export async function operationKeys(prefix: string) {
  const keys = Capacitor.isNativePlatform() ? (await Preferences.keys()).keys : Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '');
  return keys.filter(key => key.startsWith(prefix));
}
export type OperationSchool = { id: string; name: string };
export const schoolCacheKey = (actorId: string) => `operation_schools:${actorId}`;
export type AttendanceSyncState = { dojoId: string; date: string; slotId: string; state: 'received' | 'conflict' | 'error'; message?: string; at: string };
export const attendanceSyncKey = (actorId: string, dojoId: string, date: string, slotId = '') => `attendance_sync:${actorId}:${dojoId}:${date}:${slotId}`;
