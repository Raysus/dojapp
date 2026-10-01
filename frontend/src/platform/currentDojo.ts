import { useSyncExternalStore } from 'react';

export type CurrentDojo = { id: string; name: string };

const KEY = 'dojirapp.currentDojo';
const EVENT = 'dojirapp:current-dojo';

function read(): CurrentDojo | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CurrentDojo>;
    return parsed?.id ? { id: parsed.id, name: parsed.name ?? '' } : null;
  } catch {
    return null;
  }
}

let cached: CurrentDojo | null = typeof localStorage === 'undefined' ? null : read();

export function getCurrentDojo(): CurrentDojo | null {
  return cached;
}

export function setCurrentDojo(dojo: CurrentDojo | null) {
  const same = cached?.id === dojo?.id && cached?.name === dojo?.name;
  if (same) return;
  cached = dojo;
  try {
    if (dojo) localStorage.setItem(KEY, JSON.stringify(dojo));
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode: keep it in memory only.
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Keeps the id when only the route is known; the name arrives once the dashboard loads. */
export function rememberDojoId(id: string) {
  if (cached?.id === id) return;
  setCurrentDojo({ id, name: '' });
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

export function useCurrentDojo(): CurrentDojo | null {
  return useSyncExternalStore(subscribe, getCurrentDojo, () => null);
}

export function dojoIdFromPath(pathname: string): string | null {
  const match = /^\/(?:professor\/)?dojos\/([^/]+)/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}
