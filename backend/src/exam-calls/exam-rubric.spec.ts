import {
  finalScoreOf,
  newCertificateCode,
  normalizeScores,
} from './exam-rubric';

describe('exam rubric', () => {
  it('keeps valid parts on the 1.0–7.0 scale', () => {
    expect(
      normalizeScores({
        kihon: 6.25,
        kata: '5',
        kumite: 9,
        attitude: null,
        extra: 7,
      }),
    ).toEqual({
      kihon: 6.3,
      kata: 5,
    });
    expect(normalizeScores({})).toBeNull();
    expect(normalizeScores(null)).toBeNull();
  });

  it('averages the parts unless the sensei sets the final score', () => {
    expect(finalScoreOf({ kihon: 6, kata: 5, kumite: 5.5, attitude: 7 })).toBe(
      5.9,
    );
    expect(finalScoreOf({ kihon: 6 }, 6.8)).toBe(6.8);
    expect(finalScoreOf(null, 9)).toBe(7);
    expect(finalScoreOf(null)).toBeNull();
  });

  it('creates readable certificate codes', () => {
    const code = newCertificateCode();
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{10}$/);
    expect(newCertificateCode()).not.toBe(code);
  });
});
