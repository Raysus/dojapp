import { describe, expect, it } from 'vitest';
import {
  isSafeContentUrl,
  isSafeLocalContentPath,
  resolveContentUrl,
  shouldUsePdfJsViewer,
  toPdfViewerUrl,
} from '../platform/openContent';

describe('openContent PDF helpers', () => {
  it('accepts local demo paths', () => {
    expect(isSafeLocalContentPath('/demo/historia-shotokan.pdf')).toBe(true);
    expect(isSafeContentUrl('/demo/historia-shotokan.pdf')).toBe(true);
    expect(resolveContentUrl('/demo/historia-shotokan.pdf')).toBe('/demo/historia-shotokan.pdf');
    expect(isSafeLocalContentPath('../etc/passwd')).toBe(false);
  });

  it('uses direct embed for local PDFs and pdf.js for remote', () => {
    expect(shouldUsePdfJsViewer('/demo/foo.pdf')).toBe(false);
    expect(shouldUsePdfJsViewer('https://example.com/doc.pdf')).toBe(true);
    expect(toPdfViewerUrl('https://example.com/doc.pdf')).toContain(
      'mozilla.github.io/pdf.js/web/viewer.html?file=',
    );
  });
});
