import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AppNoticeStack from './AppNoticeStack';

describe('AppNoticeStack', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('updates the sticky header offset on resize and removes its state on unmount', () => {
    let height = 82;
    let onResize!: ResizeObserverCallback;
    const disconnect = vi.fn();
    const observe = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: ResizeObserverCallback) { onResize = callback; }
      observe = observe;
      disconnect = disconnect;
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ height } as DOMRect));
    const { container, unmount } = render(<AppNoticeStack><div>Aviso de ejemplo</div></AppNoticeStack>);
    expect(observe).toHaveBeenCalledWith(container.firstElementChild);
    expect(document.documentElement.style.getPropertyValue('--app-notice-height')).toBe('82px');
    expect(document.documentElement.dataset.appNotices).toBe('true');
    height = 0;
    act(() => onResize([], {} as ResizeObserver));
    expect(document.documentElement.style.getPropertyValue('--app-notice-height')).toBe('0px');
    expect(document.documentElement.dataset.appNotices).toBeUndefined();
    height = 96;
    act(() => window.dispatchEvent(new Event('resize')));
    expect(document.documentElement.style.getPropertyValue('--app-notice-height')).toBe('96px');
    unmount();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(document.documentElement.style.getPropertyValue('--app-notice-height')).toBe('');
    expect(document.documentElement.dataset.appNotices).toBeUndefined();
  });

  it('retains the window resize fallback when ResizeObserver is unavailable', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ height: 40 } as DOMRect);
    const { unmount } = render(<AppNoticeStack>{null}</AppNoticeStack>);
    expect(document.documentElement.style.getPropertyValue('--app-notice-height')).toBe('40px');
    act(() => window.dispatchEvent(new Event('resize')));
    expect(document.documentElement.dataset.appNotices).toBe('true');
    unmount();
  });
});
