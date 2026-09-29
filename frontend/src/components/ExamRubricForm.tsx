import { draftAverage, formatScore, PASSING_SCORE, RUBRIC_PARTS, type RubricDraft } from '../platform/examRubric'

type Props = {
  value: RubricDraft
  onChange: (next: RubricDraft) => void
  disabled?: boolean
  idPrefix: string
}

export default function ExamRubricForm({ value, onChange, disabled, idPrefix }: Props) {
  const average = draftAverage(value)

  return (
    <div className="examRubric">
      <div className="examRubric-grid">
        {RUBRIC_PARTS.map(part => (
          <label key={part.key} className="examRubric-part" htmlFor={`${idPrefix}-${part.key}`}>
            <span>{part.label}</span>
            <input
              id={`${idPrefix}-${part.key}`}
              className="input"
              inputMode="decimal"
              placeholder="—"
              maxLength={3}
              value={value.scores[part.key]}
              disabled={disabled}
              onChange={e => onChange({ ...value, scores: { ...value.scores, [part.key]: e.target.value } })}
            />
          </label>
        ))}
        <div className="examRubric-part examRubric-average" aria-live="polite">
          <span>Nota final</span>
          <strong className={average !== null && average < PASSING_SCORE ? 'is-low' : undefined}>
            {average === null ? '—' : formatScore(average)}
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
        onChange={e => onChange({ ...value, notes: e.target.value })}
      />
      <p className="muted examRubric-hint">Notas de 1,0 a 7,0. Deja en blanco lo que no evaluaste.</p>
    </div>
  )
}
