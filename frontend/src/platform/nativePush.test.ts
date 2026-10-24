import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerNativePush } from './nativePush';

const f = vi.hoisted(() => ({
  native: vi.fn(() => true), platform: vi.fn(() => 'android'),
  requestPermissions: vi.fn(async () => ({ receive: 'granted' })),
  register: vi.fn(async () => {}),
  addListener: vi.fn<(name: string, callback: (event: { value: string }) => void) => Promise<{ remove: () => Promise<void> }>>(),
}));
vi.mock('./native', () => ({ isNativeApp: f.native, getPlatform: f.platform }));
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: f }));
const callbacks = new Map<string, (event: { value: string }) => void>();
const removals: Array<ReturnType<typeof vi.fn>> = [];
beforeEach(() => {
  vi.useFakeTimers(); callbacks.clear(); removals.length = 0;
  f.native.mockReturnValue(true); f.platform.mockReturnValue('android');
  f.requestPermissions.mockResolvedValue({ receive: 'granted' }); f.register.mockResolvedValue(undefined);
  f.addListener.mockImplementation(async (name, callback) => {
    callbacks.set(name, callback); const remove = vi.fn(async () => {}); removals.push(remove); return { remove };
  });
});
afterEach(() => { vi.useRealTimers(); });
const flush = () => vi.advanceTimersByTimeAsync(0);
describe('native push registration', () => {
  it('rejects browser use without prompting permissions', async () => {
    f.native.mockReturnValue(false); await expect(registerNativePush()).rejects.toThrow('instalación del teléfono'); expect(f.requestPermissions).not.toHaveBeenCalled();
  });
  it('does not register when permission is denied', async () => {
    f.requestPermissions.mockResolvedValue({ receive: 'denied' }); await expect(registerNativePush()).rejects.toThrow('bloqueó'); expect(f.register).not.toHaveBeenCalled();
  });
  it('waits for listeners, resolves a token once and removes both listeners', async () => {
    const pending = registerNativePush(); await flush();
    expect(f.addListener).toHaveBeenCalledTimes(2); expect(f.register).toHaveBeenCalledOnce();
    callbacks.get('registration')!({ value: 'disposable-token' }); await expect(pending).resolves.toBe('disposable-token');
    callbacks.get('registrationError')!({ value: '' }); expect(removals.every(remove => remove.mock.calls.length === 1)).toBe(true);
  });
  it('cleans up registration errors and rejected native calls', async () => {
    const pending = registerNativePush(); const rejected = expect(pending).rejects.toThrow('Android'); await flush(); callbacks.get('registrationError')!({ value: '' }); await rejected;
    expect(removals.every(remove => remove.mock.calls.length === 1)).toBe(true);
    f.register.mockRejectedValueOnce(Error('native-secret')); const second = registerNativePush(); await expect(second).rejects.toThrow('Android');
  });
  it('times out with the iOS message and removes listeners', async () => {
    f.platform.mockReturnValue('ios'); const pending = registerNativePush(); const rejected = expect(pending).rejects.toThrow('Apple'); await vi.advanceTimersByTimeAsync(8000); await rejected;
    expect(removals.every(remove => remove.mock.calls.length === 1)).toBe(true);
  });
  it('rejects an empty registration token', async () => {
    const pending = registerNativePush(); const rejected = expect(pending).rejects.toThrow('Android'); await flush(); callbacks.get('registration')!({ value: '' }); await rejected;
  });
  it('removes a listener that finishes installing after timeout without registering', async () => {
    let release!: (value: { remove: () => Promise<void> }) => void;
    f.addListener.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const pending = registerNativePush(); const rejected = expect(pending).rejects.toThrow('Android'); await vi.advanceTimersByTimeAsync(8000); await rejected;
    const remove = vi.fn(async () => {}); release({ remove }); await flush(); expect(remove).toHaveBeenCalledOnce(); expect(f.register).not.toHaveBeenCalled();
  });
  it('handles listener setup failure without calling registration', async () => {
    f.addListener.mockRejectedValueOnce(Error('bridge failed')); await expect(registerNativePush()).rejects.toThrow('Android'); expect(f.register).not.toHaveBeenCalled();
  });
  it('still returns the token when native listener cleanup fails', async () => {
    const remove = vi.fn<() => Promise<void>>().mockRejectedValue(Error('bridge closed'));
    f.addListener.mockImplementation(async (name, callback) => { callbacks.set(name, callback); return { remove }; });
    const pending = registerNativePush(); await flush(); callbacks.get('registration')!({ value: 'qa-token' }); await expect(pending).resolves.toBe('qa-token'); await flush(); expect(remove).toHaveBeenCalledTimes(2);
  });
  it('contains cleanup errors from a listener installed after timeout', async () => {
    let release!: (value: { remove: () => Promise<void> }) => void;
    f.addListener.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const pending = registerNativePush(); const rejected = expect(pending).rejects.toThrow('Android'); await vi.advanceTimersByTimeAsync(8000); await rejected;
    const remove = vi.fn<() => Promise<void>>().mockRejectedValue(Error('bridge closed')); release({ remove }); await flush(); expect(remove).toHaveBeenCalledOnce();
  });
});
