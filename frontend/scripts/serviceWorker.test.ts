import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const source = readFileSync('public/sw.js', 'utf8');
const cacheName = source.match(/const CACHE = '([^']+)'/)![1];
function worker() {
  const handlers: Record<string, (event: Record<string, unknown>) => void> = {};
  const cache = { addAll: vi.fn(async () => undefined), put: vi.fn(async () => undefined) };
  const caches = { keys: vi.fn(async () => ['dojirapp-static-1', cacheName, 'another-app']), delete: vi.fn(async () => true), open: vi.fn(async () => cache), match: vi.fn<(request: unknown) => Promise<unknown>>(async () => undefined) };
  const fetch = vi.fn(async () => { throw new Error('offline'); });
  const clients = { claim: vi.fn(async () => undefined), matchAll: vi.fn(async () => []), openWindow: vi.fn(async () => undefined) };
  const registration = { showNotification: vi.fn(async () => undefined) };
  runInNewContext(source, {
    self: { clients, registration, location: { origin: 'https://dojirapp.cl' }, addEventListener: (type: string, handler: typeof handlers[string]) => { handlers[type] = handler; } },
    caches, fetch, URL,
  });
  return { handlers, cache, caches, clients, registration };
}

describe('offline app shell', () => {
  it('prepares the attendance route and only same-origin static assets', async () => {
    const { handlers, cache } = worker();
    const reply = vi.fn();
    let finished: Promise<unknown> = Promise.resolve();
    handlers.message({ data: { type: 'PREPARE_ATTENDANCE_SHELL', route: '/dojos/d1/attendance', assets: ['https://dojirapp.cl/assets/app.js'] },
      ports: [{ postMessage: reply }], waitUntil: (task: Promise<unknown>) => { finished = task; } });
    await finished;
    expect(cache.addAll).toHaveBeenCalledWith(['https://dojirapp.cl/assets/app.js', 'https://dojirapp.cl/dojos/d1/attendance', 'https://dojirapp.cl/']);
    expect(reply).toHaveBeenCalledWith({ ok: true });
  });

  it.each(['/api/dojos/d1/attendance', 'https://other.example/assets/app.js'])('rejects caching %s through preparation', async asset => {
    const { handlers, cache } = worker();
    const reply = vi.fn();
    let finished: Promise<unknown> = Promise.resolve();
    handlers.message({ data: { type: 'PREPARE_ATTENDANCE_SHELL', route: '/dojos/d1/attendance', assets: [asset] },
      ports: [{ postMessage: reply }], waitUntil: (task: Promise<unknown>) => { finished = task; } });
    await finished;
    expect(cache.addAll).not.toHaveBeenCalled();
    expect(reply).toHaveBeenCalledWith({ ok: false });
  });

  it('reopens the cached route offline even with tatami query parameters', async () => {
    const { handlers, caches } = worker();
    const shell = { body: 'app shell' };
    caches.match.mockImplementation(async request => request === 'https://dojirapp.cl/dojos/d1/attendance' ? shell : undefined);
    let response: Promise<unknown> = Promise.resolve();
    handlers.fetch({ request: { method: 'GET', url: 'https://dojirapp.cl/dojos/d1/attendance?tatami=1', mode: 'navigate' },
      respondWith: (task: Promise<unknown>) => { response = task; } });
    await expect(response).resolves.toBe(shell);
  });

  it('continues to exclude API requests from the worker', () => {
    const { handlers } = worker();
    const respondWith = vi.fn();
    handlers.fetch({ request: { method: 'GET', url: 'https://dojirapp.cl/api/attendance' }, respondWith });
    expect(respondWith).not.toHaveBeenCalled();
  });
});


describe('worker lifecycle and notifications', () => {
  it('removes only obsolete caches owned by Dojirapp', async () => {
    const { handlers, caches, clients } = worker();
    let task = Promise.resolve();
    handlers.activate({ waitUntil: (pending: Promise<void>) => { task = pending; } });
    await task;
    expect(caches.delete).toHaveBeenCalledExactlyOnceWith('dojirapp-static-1');
    expect(clients.claim).toHaveBeenCalledOnce();
  });
  it('does not cache unrelated same-origin data endpoints', () => {
    const { handlers } = worker();
    const respondWith = vi.fn();
    handlers.fetch({ request: { method: 'GET', url: 'https://dojirapp.cl/private-document', mode: 'cors' }, respondWith });
    expect(respondWith).not.toHaveBeenCalled();
  });
  it('delivers push text with the notification target', async () => {
    const { handlers, registration } = worker();
    let task = Promise.resolve();
    handlers.push({ data: { json: () => ({ title: 'Nueva actividad', body: 'Revisa tu agenda', url: '/familia?ver=agenda' }) }, waitUntil: (pending: Promise<void>) => { task = pending; } });
    await task;
    expect(registration.showNotification).toHaveBeenCalledWith('Nueva actividad', expect.objectContaining({ body: 'Revisa tu agenda', data: { url: '/familia?ver=agenda' } }));
  });
  it.each(['https://evil.example/login', 'https://dojirapp.cl.evil.example', 'javascript:alert(1)', 'http://[invalid'])('safely opens home for an invalid notification link %s', async url => {
    const { handlers, clients } = worker();
    let task = Promise.resolve();
    const close = vi.fn();
    handlers.notificationclick({ notification: { close, data: { url } }, waitUntil: (pending: Promise<void>) => { task = pending; } });
    await task;
    expect(close).toHaveBeenCalledOnce();
    expect(clients.openWindow).toHaveBeenCalledExactlyOnceWith('https://dojirapp.cl/');
  });
  it('opens a valid same-origin notification link', async () => {
    const { handlers, clients } = worker();
    let task = Promise.resolve();
    handlers.notificationclick({ notification: { close: vi.fn(), data: { url: '/familia?ver=agenda' } }, waitUntil: (pending: Promise<void>) => { task = pending; } });
    await task;
    expect(clients.openWindow).toHaveBeenCalledExactlyOnceWith('https://dojirapp.cl/familia?ver=agenda');
  });
});
