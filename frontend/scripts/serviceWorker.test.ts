import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const source = readFileSync('public/sw.js', 'utf8');
function worker() {
  const handlers: Record<string, (event: Record<string, unknown>) => void> = {};
  const cache = { addAll: vi.fn(async () => undefined) };
  const caches = { open: vi.fn(async () => cache), match: vi.fn<(request: unknown) => Promise<unknown>>(async () => undefined) };
  const fetch = vi.fn(async () => { throw new Error('offline'); });
  runInNewContext(source, {
    self: { location: { origin: 'https://dojirapp.cl' }, addEventListener: (type: string, handler: typeof handlers[string]) => { handlers[type] = handler; } },
    caches, fetch, URL,
  });
  return { handlers, cache, caches };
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
