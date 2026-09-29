import { randomBytes } from 'crypto'

/** Parts of a karate grading, graded on the Chilean 1.0–7.0 scale (4.0 passes). */
export const RUBRIC_PARTS = ['kihon', 'kata', 'kumite', 'attitude'] as const
export type RubricPart = (typeof RUBRIC_PARTS)[number]
export type RubricScores = Partial<Record<RubricPart, number>>

export const MIN_SCORE = 1
export const MAX_SCORE = 7
export const PASSING_SCORE = 4

function roundScore(value: number) {
  return Math.round(value * 10) / 10
}

/** Keeps only known parts with a valid score, rounded to one decimal. */
export function normalizeScores(input?: Record<string, unknown> | null): RubricScores | null {
  if (!input) return null
  const out: RubricScores = {}
  for (const part of RUBRIC_PARTS) {
    const raw = input[part]
    if (raw === null || raw === undefined || raw === '') continue
    const value = Number(raw)
    if (!Number.isFinite(value) || value < MIN_SCORE || value > MAX_SCORE) continue
    out[part] = roundScore(value)
  }
  return Object.keys(out).length ? out : null
}

/** An explicit final score wins; otherwise the average of the parts. */
export function finalScoreOf(scores: RubricScores | null, explicit?: number | null) {
  if (explicit != null && Number.isFinite(explicit)) {
    return roundScore(Math.min(MAX_SCORE, Math.max(MIN_SCORE, explicit)))
  }
  const values = scores ? Object.values(scores) : []
  if (!values.length) return null
  return roundScore(values.reduce((acc, v) => acc + v, 0) / values.length)
}

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** Short code printed on the diploma, easy to type: no 0/O or 1/I/L. */
export function newCertificateCode(length = 10) {
  const bytes = randomBytes(length)
  let code = ''
  for (let i = 0; i < length; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length]
  return code
}
