import { act, render, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import NativePushBridge from './NativePushBridge';
const f = vi.hoisted(() => ({ native: vi.fn(() => true), navigate: vi.fn(), remove: vi.fn(async () => {}), listener: vi.fn() }));
vi.mock('../platform/native', () => ({ isNativeApp: f.native }));
vi.mock('react-router-dom', () => ({ useNavigate: () => f.navigate }));
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: { addListener: f.listener } }));
let action: (event: { notification: { data: { url: unknown } } }) => void;
beforeEach(() => { f.native.mockReturnValue(true); f.remove.mockResolvedValue(undefined); f.listener.mockImplementation(async (_name, callback) => { action = callback; return { remove: f.remove }; }); });
it('ignores browsers and cleans up a native listener', async () => {
  f.native.mockReturnValue(false); render(<NativePushBridge />); expect(f.listener).not.toHaveBeenCalled();
  f.native.mockReturnValue(true); const view = render(<NativePushBridge />); await waitFor(() => expect(f.listener).toHaveBeenCalledOnce()); view.unmount(); expect(f.remove).toHaveBeenCalledOnce();
});
it('opens local routes while rejecting external and malformed destinations', async () => {
  render(<NativePushBridge />); await waitFor(() => expect(f.listener).toHaveBeenCalledOnce());
  act(() => action({ notification: { data: { url: '/account?seccion=telefono#avisos' } } })); expect(f.navigate).toHaveBeenCalledWith('/account?seccion=telefono#avisos'); f.navigate.mockClear();
  for (const url of [null, 42, 'https://outside.invalid', '//outside.invalid', '/\\outside.invalid', '/\n/outside.invalid', 'javascript:alert(1)']) act(() => action({ notification: { data: { url } } }));
  expect(f.navigate).not.toHaveBeenCalled();
});
it('removes a listener that resolves after unmount', async () => {
  let finish!: (handle: { remove: typeof f.remove }) => void;
  f.listener.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const view = render(<NativePushBridge />); await waitFor(() => expect(f.listener).toHaveBeenCalledOnce()); view.unmount();
  await act(async () => { finish({ remove: f.remove }); }); expect(f.remove).toHaveBeenCalledOnce();
});
it('tolerates an unavailable native bridge', async () => {
  f.listener.mockRejectedValueOnce(Error('plugin unavailable')); const view = render(<NativePushBridge />); await waitFor(() => expect(f.listener).toHaveBeenCalledOnce()); view.unmount();
});
it('contains native cleanup errors before and after listener installation', async () => {
  f.remove.mockRejectedValue(Error('bridge closed'));
  const first = render(<NativePushBridge />); await waitFor(() => expect(f.listener).toHaveBeenCalledOnce()); await act(async () => first.unmount());
  let finish!: (handle: {remove: typeof f.remove}) => void;
  f.listener.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const second = render(<NativePushBridge />); await waitFor(() => expect(f.listener).toHaveBeenCalledTimes(2)); second.unmount();
  await act(async () => finish({remove: f.remove})); expect(f.remove).toHaveBeenCalledTimes(2);
});
