import { safeDocumentFilename } from './document-filename';

describe('safeDocumentFilename', () => {
  it('removes path, ASCII and bidi controls while preserving ordinary names', () => {
    expect(
      safeDocumentFilename('a/b\\c\u0000\u001f\u007f\u202e\u2066.pdf'),
    ).toBe('a_b_c_____.pdf');
    expect(safeDocumentFilename('Certificado de José 🥋.pdf')).toBe(
      'Certificado de José 🥋.pdf',
    );
  });
});
