export type GradeRule = {
  minMonths: number | null;
  minClasses: number | null;
  minAge: number | null;
};

export type RequirementKey = 'months' | 'classes' | 'age';

export type RequirementItem = {
  key: RequirementKey;
  required: number;
  current: number | null;
  met: boolean;
};

export type RequirementCheck = {
  configured: boolean;
  met: boolean;
  monthsInGrade: number;
  classesInGrade: number;
  age: number | null;
  items: RequirementItem[];
  gaps: string[];
};

/** Whole months between two dates (a month counts once the same day number is reached). */
export function monthsBetween(from: Date, to: Date) {
  let months =
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 +
    (to.getUTCMonth() - from.getUTCMonth());
  if (to.getUTCDate() < from.getUTCDate()) months -= 1;
  return Math.max(0, months);
}

export function ageOn(birthDate: Date, on: Date) {
  return Math.floor(monthsBetween(birthDate, on) / 12);
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

export function isRuleConfigured(
  rule: GradeRule | null | undefined,
): rule is GradeRule {
  return Boolean(rule && (rule.minMonths || rule.minClasses || rule.minAge));
}

/**
 * What a student still needs to be allowed to sit the exam for the next grade.
 * Time and classes count from the day they reached their current grade.
 */
export function checkRequirements(
  rule: GradeRule | null | undefined,
  input: { since: Date; classesSince: number; birthDate: Date | null },
  now = new Date(),
): RequirementCheck {
  const monthsInGrade = monthsBetween(input.since, now);
  const age = input.birthDate ? ageOn(input.birthDate, now) : null;
  const items: RequirementItem[] = [];
  const gaps: string[] = [];

  if (rule?.minMonths) {
    const met = monthsInGrade >= rule.minMonths;
    items.push({
      key: 'months',
      required: rule.minMonths,
      current: monthsInGrade,
      met,
    });
    if (!met)
      gaps.push(
        `Faltan ${plural(rule.minMonths - monthsInGrade, 'mes', 'meses')} en el grado`,
      );
  }
  if (rule?.minClasses) {
    const met = input.classesSince >= rule.minClasses;
    items.push({
      key: 'classes',
      required: rule.minClasses,
      current: input.classesSince,
      met,
    });
    if (!met)
      gaps.push(
        `Faltan ${plural(rule.minClasses - input.classesSince, 'clase', 'clases')}`,
      );
  }
  if (rule?.minAge) {
    const met = age !== null && age >= rule.minAge;
    items.push({ key: 'age', required: rule.minAge, current: age, met });
    if (!met) {
      gaps.push(
        age === null
          ? 'Falta la fecha de nacimiento'
          : `Edad mínima ${rule.minAge} años`,
      );
    }
  }

  return {
    configured: items.length > 0,
    met: items.every((item) => item.met),
    monthsInGrade,
    classesInGrade: input.classesSince,
    age,
    items,
    gaps,
  };
}
