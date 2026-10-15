/// <reference types="node" />
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { needsWebShellCache } from './offlineShell';
const source = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');
async function prepare(route: string, assets: string[] = ['https://dojirapp.cl/assets/app.js']) {
  let handler!: (event: unknown) => void;
  let pending!: Promise<void>;
  const reply = vi.fn(); const addAll = vi.fn().mockResolvedValue(undefined);
  runInNewContext(source, { URL, self: { location: { origin: 'https://dojirapp.cl' }, addEventListener: (event: string, callback: typeof handler) => { if (event === 'message') handler = callback; } }, caches: { open: vi.fn().mockResolvedValue({ addAll }) } });
  handler({ data: { type: 'PREPARE_ATTENDANCE_SHELL', route, assets }, ports: [{ postMessage: reply }], waitUntil: (work: Promise<void>) => { pending = work; } });
  await pending;
  return { reply, addAll };
}
describe('offline shell route allowlist', () => {
  it('prepares the notices screen for offline reopening', async () => {
    const { reply, addAll } = await prepare('/avisos');
    expect(reply).toHaveBeenCalledWith({ ok: true });
    expect(addAll).toHaveBeenCalledWith(['https://dojirapp.cl/assets/app.js', 'https://dojirapp.cl/avisos', 'https://dojirapp.cl/']);
  });
  it('prepares the synchronization center without caching APIs', async () => { expect((await prepare('/sincronizacion')).reply).toHaveBeenCalledWith({ ok: true }); });
  it('preserves attendance preparation', async () => {
    expect((await prepare('/dojos/d1/attendance')).reply).toHaveBeenCalledWith({ ok: true });
  });
  it('never caches an API response, foreign origin or arbitrary route', async () => {
    for (const route of ['/api/users/me', '/account', 'https://other.invalid/avisos', '/avisos?token=private']) {
      const { reply, addAll } = await prepare(route); expect(reply).toHaveBeenCalledWith({ ok: false }); expect(addAll).not.toHaveBeenCalled();
    }
    expect((await prepare('/avisos', ['https://other.invalid/assets/app.js'])).reply).toHaveBeenCalledWith({ ok: false });
  });
});

describe('native and web shell preparation', () => {
  it('prepares remote native HTTPS shells', () => { expect(needsWebShellCache(true, 'https://dojirapp.cl/avisos')).toBe(true); });
  it('uses packaged assets for bundled native shells', () => {
    expect(needsWebShellCache(true, 'https://localhost/avisos')).toBe(false);
    expect(needsWebShellCache(true, 'capacitor://localhost/avisos')).toBe(false);
  });
  it('preserves web shell preparation', () => { expect(needsWebShellCache(false, 'https://dojirapp.cl/avisos')).toBe(true); });
});
