import {
  configuredAverage,
  formatScore,
  PASSING_SCORE,
  RUBRIC_PARTS,
  type ExamRubric,
  type RubricDraft,
} from "../platform/examRubric";

type Props = {
  value: RubricDraft;
  onChange: (next: RubricDraft) => void;
  disabled?: boolean;
  rubric?: ExamRubric | null;
  idPrefix: string;
};

export default function ExamRubricForm({
  value,
  onChange,
  disabled,
  idPrefix,
  rubric,
}: Props) {
  const average = configuredAverage(value, rubric);
  const parts = rubric
    ? rubric.parts.map((part) => ({
        ...part,
        label: RUBRIC_PARTS.find((p) => p.key === part.key)!.label,
      }))
    : RUBRIC_PARTS;

  return (
    <div className="examRubric">
      <div className="examRubric-grid">
        {parts.map((part) => (
          <label
            key={part.key}
            className="examRubric-part"
            htmlFor={`${idPrefix}-${part.key}`}
          >
            <span>
              {part.label}
              {rubric
                ? ` · ${rubric.parts.find((p) => p.key === part.key)!.weight}%`
                : ""}
            </span>
            {rubric ? (
              <small>
                {rubric.parts.find((p) => p.key === part.key)!.guidance} ·
                Mínimo{" "}
                {formatScore(
                  rubric.parts.find((p) => p.key === part.key)!.minimum,
                )}
              </small>
            ) : null}
            <input
              id={`${idPrefix}-${part.key}`}
              className="input"
              inputMode="decimal"
              placeholder="—"
              maxLength={3}
              value={value.scores[part.key]}
              disabled={disabled}
              onChange={(e) =>
                onChange({
                  ...value,
                  scores: { ...value.scores, [part.key]: e.target.value },
                })
              }
            />
          </label>
        ))}
        <div className="examRubric-part examRubric-average" aria-live="polite">
          <span>Nota final</span>
          <strong
            className={
              average !== null &&
              average < (rubric?.passingScore ?? PASSING_SCORE)
                ? "is-low"
                : undefined
            }
          >
            {average === null ? "—" : formatScore(average)}
          </strong>
        </div>
      </div>
      <label className="fieldLabel" htmlFor={`${idPrefix}-notes`}>
        Comentario para el alumno
      </label>
      <textarea
        id={`${idPrefix}-notes`}
        className="input"
        rows={2}
        maxLength={500}
        placeholder="Qué hizo bien y qué debe trabajar para el próximo grado"
        value={value.notes}
        disabled={disabled}
        onChange={(e) => onChange({ ...value, notes: e.target.value })}
      />
      <p className="muted examRubric-hint">
        Notas de 1,0 a 7,0.{" "}
        {rubric
          ? `Pauta: ${rubric.title}. Nota de aprobación ${formatScore(rubric.passingScore)}. Completa todos los criterios.`
          : "Deja en blanco los criterios no evaluados."}
      </p>
    </div>
  );
}
