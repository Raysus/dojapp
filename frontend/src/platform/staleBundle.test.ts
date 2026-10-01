import { afterEach, describe, expect, it, vi } from 'vitest';
import { isStaleBundleError, reloadForNewBundle } from './staleBundle';

describe('stale bundle after a deploy', () => {
  afterEach(() => {
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('recognizes a missing chunk in each browser', () => {
    expect(
      isStaleBundleError(new TypeError('Failed to fetch dynamically imported module: /a.js')),
    ).toBe(true);
    expect(isStaleBundleError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isStaleBundleError(new Error('error loading dynamically imported module'))).toBe(true);
    expect(isStaleBundleError(new Error('Cannot read properties of undefined'))).toBe(false);
  });

  it('reloads only once per minute', () => {
    const reload = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ reload } as unknown as Location);
    expect(reloadForNewBundle()).toBe(true);
    expect(reloadForNewBundle()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
