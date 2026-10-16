import { randomBytes } from 'crypto';

/** Parts of a karate grading, graded on the Chilean 1.0–7.0 scale (4.0 passes). */
export const RUBRIC_PARTS = ['kihon', 'kata', 'kumite', 'attitude'] as const;
export type RubricPart = (typeof RUBRIC_PARTS)[number];
export type RubricScores = Partial<Record<RubricPart, number>>;

export const MIN_SCORE = 1;
export const MAX_SCORE = 7;
export const PASSING_SCORE = 4;

function roundScore(value: number) {
  return Math.round(value * 10) / 10;
}

/** Keeps only known parts with a valid score, rounded to one decimal. */
export function normalizeScores(
  input?: Record<string, unknown> | null,
): RubricScores | null {
  if (!input) return null;
  const out: RubricScores = {};
  for (const part of RUBRIC_PARTS) {
    const raw = input[part];
    if (raw === null || raw === undefined || raw === '') continue;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < MIN_SCORE || value > MAX_SCORE)
      continue;
    out[part] = roundScore(value);
  }
  return Object.keys(out).length ? out : null;
}

/** An explicit final score wins; otherwise the average of the parts. */
export function finalScoreOf(
  scores: RubricScores | null,
  explicit?: number | null,
) {
  if (explicit != null && Number.isFinite(explicit)) {
    return roundScore(Math.min(MAX_SCORE, Math.max(MIN_SCORE, explicit)));
  }
  const values = scores ? Object.values(scores) : [];
  if (!values.length) return null;
  return roundScore(values.reduce((acc, v) => acc + v, 0) / values.length);
}

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Short code printed on the diploma, easy to type: no 0/O or 1/I/L. */
export function newCertificateCode(length = 10) {
  const bytes = randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i++)
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return code;
}

export type ExamRubric = {
  title: string;
  passingScore: number;
  parts: Array<{
    key: RubricPart;
    weight: number;
    minimum: number;
    guidance: string;
  }>;
};
export function validateRubric(value: unknown): ExamRubric {
  const r = value as ExamRubric;
  if (
    !r ||
    typeof r.title !== 'string' ||
    !r.title.trim() ||
    r.title.length > 100 ||
    !Number.isFinite(r.passingScore) ||
    r.passingScore < 1 ||
    r.passingScore > 7 ||
    !Array.isArray(r.parts) ||
    !r.parts.length ||
    r.parts.length > 4
  )
    throw new Error('Pauta inválida');
  const keys = new Set<string>();
  for (const part of r.parts) {
    if (
      !part ||
      !RUBRIC_PARTS.includes(part.key) ||
      keys.has(part.key) ||
      !Number.isFinite(part.weight) ||
      part.weight <= 0 ||
      part.weight > 100 ||
      !Number.isFinite(part.minimum) ||
      part.minimum < 1 ||
      part.minimum > 7 ||
      typeof part.guidance !== 'string' ||
      part.guidance.length > 500
    )
      throw new Error('Criterio inválido');
    keys.add(part.key);
  }
  if (
    Math.abs(r.parts.reduce((sum, part) => sum + part.weight, 0) - 100) > 0.001
  )
    throw new Error('Los pesos deben sumar 100%');
  return {
    title: r.title.trim(),
    passingScore: r.passingScore,
    parts: r.parts.map((p) => ({
      key: p.key,
      weight: p.weight,
      minimum: p.minimum,
      guidance: p.guidance.trim(),
    })),
  };
}
export function evaluateRubric(
  rubric: ExamRubric,
  scores: RubricScores | null,
) {
  if (rubric.parts.some((part) => scores?.[part.key] == null))
    throw new Error('Completa todos los criterios de la pauta');
  const score = roundScore(
    rubric.parts.reduce(
      (sum, part) => sum + (scores![part.key]! * part.weight) / 100,
      0,
    ),
  );
  return {
    score,
    passes:
      score >= rubric.passingScore &&
      rubric.parts.every((part) => scores![part.key]! >= part.minimum),
  };
}
