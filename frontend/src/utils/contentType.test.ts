import { describe, expect, it } from 'vitest';
import { formatContentType } from './contentType';

describe('formatContentType', () => {
  it('returns Spanish labels for content types', () => {
    expect(formatContentType('PDF')).toBe('PDF');
    expect(formatContentType('TEXT')).toBe('Texto');
    expect(formatContentType('VIDEO')).toBe('Video');
    expect(formatContentType('LINK')).toBe('Enlace');
  });
});
