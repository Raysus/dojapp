import { beforeEach, describe, expect, it } from 'vitest';
import { readTatamiPin, saveTatamiPin, tatamiPinMatches } from './tatamiPin';

describe('tatamiPin', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it('keeps a four-digit exit code for this session', () => {
    expect(readTatamiPin()).toBeNull();
    saveTatamiPin('1948');
    expect(readTatamiPin()).toBe('1948');
    expect(tatamiPinMatches('1948')).toBe(true);
    expect(tatamiPinMatches('0000')).toBe(false);
  });
});
