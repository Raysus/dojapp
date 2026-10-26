import { useSelectionReset } from '../hooks/useSelectionReset';
import { ENROLLMENT_STAGES } from '../platform/enrollmentStage';
import { useEffect, useState } from 'react'
import { api } from '../api/axios'
import { apiErrorMessage } from '../utils/apiError'
import { todayInChile } from '../utils/eventFormat'
import type { EnrollmentRow } from '../services/enrollment.service'
export default function EnrollmentStage({
  dojoId,
  row,
  onUpdated,
}: {
  dojoId: string
  row: EnrollmentRow
  onUpdated: () => Promise<void>
}) {
  const [stage, setStage] = useState(row.reviewStage ?? 'NEW'),
    [trialDate, setTrialDate] = useState(row.trialDate?.slice(0, 10) ?? ''),
    [note, setNote] = useState(row.stageNote ?? '')
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('')
  useSelectionReset([row.reviewStage, row.trialDate, row.stageNote], () => {
    setStage(row.reviewStage ?? 'NEW');
    setTrialDate(row.trialDate?.slice(0, 10) ?? '');
    setNote(row.stageNote ?? '');
  });
  useEffect(() => {
  }, [row.reviewStage, row.trialDate, row.stageNote])
  if (row.status !== 'PENDING_REVIEW') return null
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        setError('')
        setNotice('')
        try {
          await api.patch(`/dojos/${dojoId}/enrollments/${row.id}/stage`, {
            stage,
            trialDate: stage === 'TRIAL' ? trialDate : undefined,
            note: note.trim() || undefined,
          })
          await onUpdated()
          setNotice('Etapa guardada.')
        } catch (err) {
          setError(apiErrorMessage(err) ?? 'No se pudo guardar la etapa.')
        } finally {
          setBusy(false)
        }
      }}
    >
      <h4>Seguimiento de la inscripción</h4>
      <label className="fieldLabel">
        Etapa
        <select
          className="input"
          value={stage}
          onChange={(e) => setStage(e.target.value)}
        >
          {Object.entries(ENROLLMENT_STAGES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {stage === 'TRIAL' && (
        <label className="fieldLabel">
          Fecha de clase de prueba
          <input
            className="input"
            required
            type="date"
            min={todayInChile()}
            value={trialDate}
            onChange={(e) => setTrialDate(e.target.value)}
          />
        </label>
      )}
      <label className="fieldLabel">
        Pendientes o coordinación interna
        <textarea
          className="input"
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <p className="muted">
        Esta nota es interna. La etapa no crea una matrícula ni envía mensajes
        al responsable. Usa «Reservar cupo para clase de prueba» para confirmar una plaza; coordina la prueba con la familia; participación y
        lesiones deben estar aceptadas y vigentes. Imagen sigue siendo opcional.
      </p>
      <button type="submit" className="button secondary" disabled={busy}>
        {busy ? 'Guardando…' : 'Guardar etapa'}
      </button>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </form>
  )
}
