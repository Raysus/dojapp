/** Accounts of the example school behind "Ver demo"; the API rejects their writes. */
export const DEMO_DOMAIN = 'demo.dojirapp.cl';

export const isDemoEmail = (email: string | null | undefined) =>
  !!email && email.toLowerCase().endsWith(`@${DEMO_DOMAIN}`);

export type DemoRole = 'profesor' | 'alumno' | 'apoderado';

const DEMO_BLOCKED_EVENT = 'dojirapp:demo-blocked';

/** The API answers demo writes with 403 and this message (see backend demo.catalog.ts). */
export const isDemoBlock = (data: unknown) =>
  typeof data === 'object' &&
  data !== null &&
  typeof (data as { message?: unknown }).message === 'string' &&
  (data as { message: string }).message.startsWith('Esta es una escuela de ejemplo');

export const emitDemoBlocked = () => window.dispatchEvent(new Event(DEMO_BLOCKED_EVENT));

export function onDemoBlocked(handler: () => void) {
  window.addEventListener(DEMO_BLOCKED_EVENT, handler);
  return () => window.removeEventListener(DEMO_BLOCKED_EVENT, handler);
}

export function homeForRole(role: string) {
  if (role === 'PROFESSOR') return '/professor';
  if (role === 'STUDENT') return '/student';
  if (role === 'GUARDIAN') return '/familia';
  if (role === 'ADMIN') return '/admin';
  return '/unauthorized';
}
