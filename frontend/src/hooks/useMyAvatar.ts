import { useEffect, useSyncExternalStore } from 'react';
import { useAuth } from '../auth/AuthContext';
import { getMyAvatar } from '../services/users.service';

const CACHE_PREFIX = 'dojirapp.avatar.';
const listeners = new Set<() => void>();
const memory = new Map<string, string | null>();
const inFlight = new Set<string>();

function read(userId: string): string | null | undefined {
  if (memory.has(userId)) return memory.get(userId);
  const cached = sessionStorage.getItem(CACHE_PREFIX + userId);
  if (cached === null) return undefined;
  const value = cached || null;
  memory.set(userId, value);
  return value;
}

/** Updates every place showing the photo, right after it is saved or removed. */
export function setMyAvatarCache(userId: string, dataUrl: string | null) {
  memory.set(userId, dataUrl);
  try {
    sessionStorage.setItem(CACHE_PREFIX + userId, dataUrl ?? '');
  } catch {
    // Storage full: the photo is still kept in memory for this session.
  }
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The signed-in user's photo as a data URL, or null when they have none. */
export function useMyAvatar(): string | null {
  const { user } = useAuth();
  const userId = user?.sub ?? null;
  const value = useSyncExternalStore(subscribe, () => (userId ? read(userId) : null));

  useEffect(() => {
    if (!userId || value !== undefined || inFlight.has(userId)) return;
    inFlight.add(userId);
    getMyAvatar()
      .then(res => setMyAvatarCache(userId, res.dataUrl))
      .catch(() => undefined)
      .finally(() => inFlight.delete(userId));
  }, [userId, value]);

  return value ?? null;
}
