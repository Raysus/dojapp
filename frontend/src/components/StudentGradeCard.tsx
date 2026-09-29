import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { changeStripes, getGradeStatus, type GradeStatus, type RequirementItem } from '../services/gradeRules.service'
import { apiErrorMessage } from '../utils/apiError'
import StripeDots from './StripeDots'

type Props = {
  dojoId: string
  studentId: string
  /** Changes whenever the grade may have changed elsewhere on the page. */
  refreshKey: unknown
}

function requirementText(item: RequirementItem) {
  if (item.key === 'months') return `${item.current ?? 0} de ${item.required} meses en el grado`
  if (item.key === 'classes') return `${item.current ?? 0} de ${item.required} clases desde su último grado`
  return item.current === null ? `Edad mínima ${item.required} años (falta fecha de nacimiento)` : `${item.current} años (mínimo ${item.required})`
}

export default function StudentGradeCard({ dojoId, studentId, refreshKey }: Props) {
  const [status, setStatus] = useState<GradeStatus | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    getGradeStatus(dojoId, studentId)
      .then(s => {
        if (alive) setStatus(s)
      })
      .catch(() => {
        if (alive) setStatus(null)
      })
    return () => {
      alive = false
    }
  }, [dojoId, studentId, refreshKey])

  const evaluation = status?.evaluation
  if (!status?.currentGrade || !evaluation) return null

  const step = async (delta: 1 | -1) => {
    setSaving(true)
    setError(null)
    try {
      setStatus(await changeStripes(dojoId, studentId, delta))
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo cambiar la tira')
    } finally {
      setSaving(false)
    }
  }

  const requirements = evaluation.requirements
  const lastAward = status.stripeHistory[status.stripeHistory.length - 1]

  return (
    <div className="card gradeCard">
      <div className="dojo-cardHeader">
        <h3 style={{ margin: 0 }}>Progreso en el grado</h3>
        <Link className="button ghost small" to={`/dojos/${dojoId}/grados`}>
          Requisitos
        </Link>
      </div>

      {evaluation.maxStripes > 0 ? (
        <div className="gradeCard-stripes">
          <div>
            <div className="muted">Tiras de {status.currentGrade.name}</div>
            <StripeDots count={evaluation.stripes} max={evaluation.maxStripes} />
            {lastAward ? (
              <div className="muted gradeCard-last">
                Última: {new Date(lastAward.awardedAt).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })} ·{' '}
                {lastAward.awardedBy}
              </div>
            ) : null}
          </div>
          <div className="gradeCard-stepper">
            <button
              className="button secondary small"
              type="button"
              aria-label="Quitar tira"
              disabled={saving || evaluation.stripes === 0}
              onClick={() => void step(-1)}
            >
              −
            </button>
            <button
              className="button small"
              type="button"
              disabled={saving || evaluation.stripes >= evaluation.maxStripes}
              onClick={() => void step(1)}
            >
              + Tira
            </button>
          </div>
        </div>
      ) : null}

      {evaluation.nextGrade ? (
        requirements?.configured ? (
          <div className="gradeCard-reqs">
            <div className="muted">
              Para rendir {evaluation.nextGrade.name}
              {requirements.met ? ' · cumple los requisitos' : ''}
            </div>
            <ul className="reqList">
              {requirements.items.map(item => (
                <li key={item.key} className={item.met ? 'is-met' : 'is-missing'}>
                  <span aria-hidden="true">{item.met ? '✓' : '·'}</span>
                  {requirementText(item)}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="muted" style={{ marginTop: 10 }}>
            Próximo grado: {evaluation.nextGrade.name}. Sin requisitos de tiempo ni clases configurados.
          </p>
        )
      ) : (
        <p className="muted" style={{ marginTop: 10 }}>Está en el grado más alto del programa.</p>
      )}

      {error ? <p className="alert error" style={{ marginTop: 10 }}>{error}</p> : null}
    </div>
  )
}
