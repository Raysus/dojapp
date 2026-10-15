import axios from 'axios';
import { Capacitor } from '@capacitor/core';
import { api } from '../api/axios';
import { jwtDecode } from 'jwt-decode';
import { getCachedToken } from '../platform/token';
import { listQueuedClassRequests, rememberClassRequest, removeQueuedClassRequest, updateQueuedClassRequest } from '../platform/classRequestsOffline';
import { apiErrorMessage } from '../utils/apiError';
import { createClassRequest } from './classRequests.service';

const syncing = new Map<string, Promise<void>>();
const isActor = (actorId: string) => {
  try { return jwtDecode<{ sub: string }>(getCachedToken() ?? '').sub === actorId; } catch { return false; }
};
export function syncClassRequests(actorId: string): Promise<void> {
  const running = syncing.get(actorId);
  if (running) return running;
  const work = async () => {
    const attempted = new Set<string>();
    while (true) {
      const item = (await listQueuedClassRequests(actorId)).find(row => !row.blocked && !attempted.has(row.id));
      if (!item) return;
      attempted.add(item.id);
      if (!isActor(actorId) || (!Capacitor.isNativePlatform() && !navigator.onLine)) return;
      const session = jwtDecode<{ exp?: number }>(getCachedToken()!);
      if (session.exp && session.exp * 1000 <= Date.now()) {
        // Use the existing interceptor to refresh; never relax session validation for offline work.
        await api.get('/users/me');
        if (!isActor(actorId)) return;
      }
      await updateQueuedClassRequest(item, { attemptedAt: new Date().toISOString(), error: undefined });
      if (!isActor(actorId)) return;
      const token = getCachedToken()!;
      try {
        const notice = await createClassRequest(item.dojoId, item.input, token);
        // Scope acknowledgements to the account that submitted them, even if the user signed out meanwhile.
        await rememberClassRequest(actorId, item.dojoId, item.studentId, notice);
        await removeQueuedClassRequest(item);
      } catch (error) {
        const status = axios.isAxiosError(error) ? error.response?.status : undefined;
        const blocked = status != null && status >= 400 && status < 500 && status !== 408 && status !== 429 && status !== 401;
        await updateQueuedClassRequest(item, { blocked, error: apiErrorMessage(error) ?? 'No se confirmó el envío. Se reintentará con conexión.' });
        if (!blocked) return;
      }
    }
  };
  const task = (async () => {
    if (navigator.locks) await navigator.locks.request(`dojirapp:class-requests:${actorId}`, async () => { await work(); });
    else await work();
  })()
    .finally(() => { if (syncing.get(actorId) === task) syncing.delete(actorId); });
  syncing.set(actorId, task);
  return task;
}
