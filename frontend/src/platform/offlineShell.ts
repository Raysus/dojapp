import { isNativeApp } from './native';

/** Remote native shells need the same static cache as the web; bundled shells already have assets. */
export function needsWebShellCache(native = isNativeApp(), href = location.href): boolean {
  const url = new URL(href);
  return !native || (url.protocol === 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
}

/** Cache only the public app shell and already loaded static assets. API responses are excluded. */
async function prepareShell(route: string): Promise<void> {
  if (!needsWebShellCache() || !import.meta.env.PROD) return;
  if (!('serviceWorker' in navigator)) throw new Error('El navegador no admite abrir la app sin conexión.');
  const registration = await new Promise<ServiceWorkerRegistration>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('El modo sin conexión aún no está listo. Recarga la app.')), 12000);
    void navigator.serviceWorker.ready.then(value => {
      window.clearTimeout(timer);
      resolve(value);
    }, error => { window.clearTimeout(timer); reject(error); });
  });
  if (!registration.active) throw new Error('El modo sin conexión aún no está listo.');
  const assets = [...new Set([
    ...Array.from(document.scripts).map(script => script.src),
    ...Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).map(link => link.href),
    ...performance.getEntriesByType('resource').map(entry => entry.name),
  ].filter(value => {
    try {
      const url = new URL(value, location.href);
      return url.origin === location.origin && url.pathname.startsWith('/assets/');
    } catch { return false; }
  }))];
  await new Promise<void>((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => {
      channel.port1.close();
      reject(new Error('No se pudo preparar la apertura sin conexión. Recarga la app e inténtalo de nuevo.'));
    }, 20000);
    channel.port1.onmessage = event => {
      window.clearTimeout(timer);
      channel.port1.close();
      if (event.data?.ok) resolve();
      else reject(new Error('No se pudieron descargar los archivos de la app.'));
    };
    registration.active!.postMessage({ type: 'PREPARE_ATTENDANCE_SHELL',
      route, assets }, [channel.port2]);
  });
}

export const prepareAttendanceShell = (dojoId: string) => prepareShell(`/dojos/${encodeURIComponent(dojoId)}/attendance`);
export const prepareClassRequestsShell = () => prepareShell('/avisos');

export const prepareSyncCenterShell = () => prepareShell('/sincronizacion');

export const prepareExamShell = (dojoId: string) => prepareShell(`/dojos/${encodeURIComponent(dojoId)}/exams`);
export const prepareTheoryShell = () => prepareShell('/evaluacion');
