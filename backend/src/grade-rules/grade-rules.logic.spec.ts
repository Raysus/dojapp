import { ageOn, checkRequirements, monthsBetween } from './grade-rules.logic';

const d = (iso: string) => new Date(`${iso}T12:00:00.000Z`);

describe('grade rules', () => {
  it('counts whole months and years', () => {
    expect(monthsBetween(d('2026-03-15'), d('2026-09-14'))).toBe(5);
    expect(monthsBetween(d('2026-03-15'), d('2026-09-15'))).toBe(6);
    expect(ageOn(d('2014-10-01'), d('2026-09-29'))).toBe(11);
    expect(ageOn(d('2014-09-29'), d('2026-09-29'))).toBe(12);
  });

  it('lists what is missing to sit the next exam', () => {
    const check = checkRequirements(
      { minMonths: 6, minClasses: 40, minAge: 12 },
      { since: d('2026-05-01'), classesSince: 31, birthDate: d('2015-01-10') },
      d('2026-09-29'),
    );
    expect(check).toMatchObject({
      configured: true,
      met: false,
      monthsInGrade: 4,
      age: 11,
    });
    expect(check.gaps).toEqual([
      'Faltan 2 meses en el grado',
      'Faltan 9 clases',
      'Edad mínima 12 años',
    ]);
  });

  it('passes when every requirement is met', () => {
    const check = checkRequirements(
      { minMonths: 3, minClasses: 24, minAge: null },
      { since: d('2026-05-01'), classesSince: 30, birthDate: null },
      d('2026-09-29'),
    );
    expect(check).toMatchObject({ met: true, gaps: [] });
  });

  it('asks for the birth date when there is a minimum age', () => {
    const check = checkRequirements(
      { minMonths: null, minClasses: null, minAge: 14 },
      { since: d('2026-01-01'), classesSince: 0, birthDate: null },
      d('2026-09-29'),
    );
    expect(check.gaps).toEqual(['Falta la fecha de nacimiento']);
  });

  it('is open when the school set no rule', () => {
    expect(
      checkRequirements(
        null,
        { since: d('2026-09-01'), classesSince: 0, birthDate: null },
        d('2026-09-29'),
      ),
    ).toMatchObject({ configured: false, met: true, items: [] });
  });
});
