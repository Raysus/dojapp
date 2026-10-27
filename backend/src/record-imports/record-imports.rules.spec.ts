import {
  historicalDate,
  identityProblems,
  normalizedHistory,
  fingerprint,
  signPreview,
  verifyPreview,
} from './record-imports.rules';

describe('record import boundaries', () => {
  const now = new Date('2026-10-27T15:00:00Z');
  it('accepts real historical dates but rejects impossible, numeric and future dates', () => {
    expect(historicalDate('2026-10-27', now)).toEqual(new Date('2026-10-27'));
    for (const value of [
      '2026-02-31',
      '2026-13-01',
      '46027',
      '2026-10-28',
      '1999-01-01',
    ])
      expect(historicalDate(value, now)).toBeNull();
  });
  it('requires an explicit valid student identifier', () => {
    expect(identityProblems({ line: 2, date: '2026-01-01' })).toHaveLength(1);
    expect(
      identityProblems({
        line: 2,
        date: '2026-01-01',
        rut: '11.111.111-2',
        email: 'invalid',
      }),
    ).toHaveLength(2);
    expect(
      identityProblems({ line: 2, date: '2026-01-01', rut: '12.345.678-5' }),
    ).toEqual([]);
  });
  it('normalizes optional input deterministically for idempotent confirmation', () => {
    const row = normalizedHistory({
      line: 2,
      date: '2026-01-01',
      email: ' ALUMNO@EXAMPLE.TEST ',
      reference: ' REC-1 ',
    });
    expect(row.email).toBe('alumno@example.test');
    expect(row.reference).toBe('REC-1');
    expect(fingerprint(row)).toBe(fingerprint({ ...row }));
  });
  it('binds a preview to the actor, school, operation and exact source content', () => {
    const digest = fingerprint([{ amountCents: 30000 }]);
    const token = signPreview(
      'local-test-secret',
      'teacher',
      'school',
      'BANK',
      digest,
      now.getTime(),
    );
    expect(() =>
      verifyPreview(
        'local-test-secret',
        'teacher',
        'school',
        'BANK',
        digest,
        token,
        now.getTime(),
      ),
    ).not.toThrow();
    for (const [actor, school, kind, hash] of [
      ['other', 'school', 'BANK', digest],
      ['teacher', 'other', 'BANK', digest],
      ['teacher', 'school', 'HISTORY_PAYMENT', digest],
      ['teacher', 'school', 'BANK', fingerprint([{ amountCents: 1 }])],
    ]) {
      expect(() =>
        verifyPreview(
          'local-test-secret',
          actor,
          school,
          kind,
          hash,
          token,
          now.getTime(),
        ),
      ).toThrow();
    }
    expect(() =>
      verifyPreview(
        'different-key',
        'teacher',
        'school',
        'BANK',
        digest,
        token,
        now.getTime(),
      ),
    ).toThrow();
    expect(() =>
      verifyPreview(
        'local-test-secret',
        'teacher',
        'school',
        'BANK',
        digest,
        token,
        now.getTime() + 901000,
      ),
    ).toThrow();
    expect(() =>
      verifyPreview(
        'local-test-secret',
        'teacher',
        'school',
        'BANK',
        digest,
        'bad-token',
        now.getTime(),
      ),
    ).toThrow();
  });
});
