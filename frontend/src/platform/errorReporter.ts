import { getApiBaseUrl } from './env';
import { isStaleBundleError } from './staleBundle';

const MAX_PER_PAGE = 10;
const sent = new Set<string>();
let installed = false;

type Reportable = { message: string; stack?: string };

function toReportable(value: unknown): Reportable | null {
  if (value instanceof Error) return { message: `${value.name}: ${value.message}`, stack: value.stack };
  if (typeof value === 'string') return { message: value };
  return null;
}

/** Axios errors are expected (offline, 4xx); the API logs its own 5xx. */
function isHttpError(value: unknown): boolean {
  return typeof value === 'object' && value !== null && (value as { isAxiosError?: boolean }).isAxiosError === true;
}

export function reportError(value: unknown) {
  if (isHttpError(value) || isStaleBundleError(value)) return;
  const error = toReportable(value);
  if (!error || sent.size >= MAX_PER_PAGE) return;
  const key = error.message.slice(0, 200);
  if (sent.has(key)) return;
  sent.add(key);

  const body = JSON.stringify({
    message: error.message.slice(0, 2000),
    stack: error.stack?.slice(0, 8000),
    path: window.location.pathname.slice(0, 500),
    release: String(import.meta.env.VITE_APP_RELEASE ?? 'dev').slice(0, 60),
  });
  try {
    void fetch(`${getApiBaseUrl()}/errors/client`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
      credentials: 'omit',
    }).catch(() => undefined);
  } catch {
    /* reporting must never throw */
  }
}

export function installErrorReporter() {
  if (installed || import.meta.env.DEV) return;
  installed = true;
  window.addEventListener('error', event => reportError(event.error ?? event.message));
  window.addEventListener('unhandledrejection', event => reportError(event.reason));
}
