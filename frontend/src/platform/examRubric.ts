import type { ExamScores } from "../types/student";

export type RubricKey = keyof ExamScores;

export const RUBRIC_PARTS: ReadonlyArray<{ key: RubricKey; label: string }> = [
  { key: "kihon", label: "Kihon" },
  { key: "kata", label: "Kata" },
  { key: "kumite", label: "Kumite" },
  { key: "attitude", label: "Actitud" },
];

export const MIN_SCORE = 1;
export const MAX_SCORE = 7;
export const PASSING_SCORE = 4;

export type RubricDraft = {
  scores: Record<RubricKey, string>;
  notes: string;
};

export function emptyRubric(): RubricDraft {
  return {
    scores: { kihon: "", kata: "", kumite: "", attitude: "" },
    notes: "",
  };
}

/** Chilean 1.0–7.0 scale; accepts "5", "5,5" or "5.5". Empty means not graded. */
export function parseScore(raw: string): number | null | "invalid" {
  const text = raw.trim().replace(",", ".");
  if (!text) return null;
  if (!/^\d(\.\d)?$/.test(text)) return "invalid";
  const value = Number(text);
  return value >= MIN_SCORE && value <= MAX_SCORE ? value : "invalid";
}

export function rubricAverage(
  scores: ExamScores | null | undefined,
): number | null {
  const values = Object.values(scores ?? {}).filter(
    (v): v is number => typeof v === "number",
  );
  if (!values.length) return null;
  return (
    Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10
  );
}

export function formatScore(value: number) {
  return value.toLocaleString("es-CL", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

export function rubricToEvaluation(
  draft: RubricDraft,
):
  | { ok: true; notes: string; scores: ExamScores }
  | { ok: false; error: string } {
  const scores: ExamScores = {};
  for (const part of RUBRIC_PARTS) {
    const value = parseScore(draft.scores[part.key]);
    if (value === "invalid") {
      return {
        ok: false,
        error: `La nota de ${part.label} debe ir de 1,0 a 7,0`,
      };
    }
    if (value !== null) scores[part.key] = value;
  }
  return { ok: true, notes: draft.notes.trim(), scores };
}

export function draftAverage(draft: RubricDraft) {
  const result = rubricToEvaluation(draft);
  return result.ok ? rubricAverage(result.scores) : null;
}

export type ExamRubric = {
  title: string;
  passingScore: number;
  parts: Array<{
    key: RubricKey;
    weight: number;
    minimum: number;
    guidance: string;
  }>;
};
export function configuredAverage(
  draft: RubricDraft,
  rubric?: ExamRubric | null,
) {
  if (!rubric) return draftAverage(draft);
  const evaluation = rubricToEvaluation(draft);
  if (
    !evaluation.ok ||
    rubric.parts.some((part) => evaluation.scores[part.key] == null)
  )
    return null;
  return (
    Math.round(
      rubric.parts.reduce(
        (sum, part) => sum + (evaluation.scores[part.key]! * part.weight) / 100,
        0,
      ) * 10,
    ) / 10
  );
}
export function meetsRubric(draft: RubricDraft, rubric: ExamRubric) {
  const score = configuredAverage(draft, rubric);
  return (
    score != null &&
    score >= rubric.passingScore &&
    rubric.parts.every((part) => {
      const value = parseScore(draft.scores[part.key]);
      return typeof value === "number" && value >= part.minimum;
    })
  );
}
