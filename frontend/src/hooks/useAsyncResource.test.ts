import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useAsyncResource } from './useAsyncResource';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('useAsyncResource', () => {
  it('hides the previous query immediately and ignores an obsolete response', async () => {
    const oldRequest = deferred<string>(), newRequest = deferred<string>();
    const oldLoad = () => oldRequest.promise, newLoad = () => newRequest.promise;
    const { result, rerender } = renderHook(({ load }) => useAsyncResource(load), { initialProps: { load: oldLoad } });
    rerender({ load: newLoad });
    await act(async () => { oldRequest.resolve('old school'); });
    expect(result.current.data).toBeNull();
    expect(result.current.loading).toBe(true);
    await act(async () => { newRequest.resolve('new school'); });
    expect(result.current.data).toBe('new school');
  });

  it('clears displayed data while a new revision loads and surfaces failures', async () => {
    const pending = deferred<string>();
    const load = vi.fn<() => Promise<string>>().mockResolvedValueOnce('first').mockImplementationOnce(() => pending.promise);
    const { result, rerender } = renderHook(({ revision }) => useAsyncResource(load, true, revision), { initialProps: { revision: 0 } });
    await waitFor(() => expect(result.current.data).toBe('first'));
    rerender({ revision: 1 });
    expect(result.current.data).toBeNull();
    await act(async () => { pending.reject(new Error('connection lost')); });
    expect(result.current.error).toEqual(new Error('connection lost'));
    expect(result.current.loading).toBe(false);
  });

  it('does not load while disabled and ignores a rejection after disabling', async () => {
    const pending = deferred<string>();
    const load = vi.fn(() => pending.promise);
    const { result, rerender } = renderHook(({ enabled }) => useAsyncResource(load, enabled), { initialProps: { enabled: false } });
    expect(load).not.toHaveBeenCalled();
    rerender({ enabled: true });
    await waitFor(() => expect(load).toHaveBeenCalledOnce());
    rerender({ enabled: false });
    await act(async () => { pending.reject(new Error('obsolete')); });
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBeNull();
  });
});
