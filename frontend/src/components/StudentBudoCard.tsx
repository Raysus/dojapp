import { useEffect, useState, type FormEvent } from 'react'
import {
  getStudentBudo,
  getTransferTargets,
  transferStudent,
  type BudoBook,
  type TransferTargets,
} from '../services/budo.service'
import { getStudentTournaments, type TournamentResults } from '../services/tournaments.service'
import { BUDO_KIND_LABEL, DISCIPLINE_LABEL, medalsText, PLACE_LABEL } from '../platform/tournament'
import { apiErrorMessage } from '../utils/apiError'

type Props = {
  dojoId: string
  studentId: string
  studentName: string
  onTransferred: (toDojoName: string) => void
}

const shortDate = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('es-CL', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })

export default function StudentBudoCard({ dojoId, studentId, studentName, onTransferred }: Props) {
  const [results, setResults] = useState<TournamentResults | null>(null)
  const [book, setBook] = useState<BudoBook | null>(null)
  const [targets, setTargets] = useState<TransferTargets | null>(null)
  const [moving, setMoving] = useState(false)
  const [toDojoId, setToDojoId] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void getStudentTournaments(dojoId, studentId)
      .then(r => alive && setResults(r))
      .catch(() => undefined)
    void getStudentBudo(dojoId, studentId)
      .then(b => alive && setBook(b))
      .catch(() => undefined)
    void getTransferTargets(dojoId)
      .then(t => alive && setTargets(t))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [dojoId, studentId])

  const onTransfer = async (e: FormEvent) => {
    e.preventDefault()
    const target = targets?.dojos.find(d => d.id === toDojoId)
    if (!target) return
    const warning = target.sameStyle ? '' : ' Esa escuela tiene otro estilo: allá le asignarán grado.'
    if (!window.confirm(`¿Trasladar a ${studentName} a ${target.name}? Dejará de aparecer en esta escuela.${warning}`)) return
    setSaving(true)
    setError(null)
    try {
      const res = await transferStudent(dojoId, studentId, { toDojoId, note: note.trim() || undefined })
      onTransferred(res.toDojoName)
    } catch (err) {
      setError(apiErrorMessage(err) ?? 'No se pudo trasladar.')
      setSaving(false)
    }
  }

  const medals = results?.medals
  const hasResults = Boolean(results?.results.length)
  const records = book?.records ?? []
  const transfers = book?.transfers ?? []
  const canTransfer = Boolean(targets?.dojos.length)

  if (!hasResults && !records.length && !transfers.length && !canTransfer) return null

  return (
    <div className="card">
      <h3>Torneos y libreta de budo</h3>

      {hasResults && medals ? (
        <>
          <div className="medalCounts">
            <span className="pill">{medalsText(medals)}</span>
          </div>
          <ul className="timeline compact" style={{ marginTop: 10 }}>
            {results!.results.slice(0, 8).map(r => (
              <li key={r.id}>
                <span className="timeline-title">{r.place ? PLACE_LABEL[r.place] : 'Participó'}</span>
                <span className="muted">
                  {' '}
                  · {r.title}
                  {r.category ? ` · ${r.category}` : r.discipline ? ` · ${DISCIPLINE_LABEL[r.discipline]}` : ''} ·{' '}
                  {shortDate(r.date)}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {records.length ? (
        <>
          <h4 style={{ marginTop: 14 }}>Libreta</h4>
          <ul className="timeline compact">
            {records.map(r => (
              <li key={r.id}>
                <span className="timeline-title">{r.title}</span>
                <span className="muted">
                  {' '}
                  · {BUDO_KIND_LABEL[r.kind]}
                  {r.instructor ? ` · ${r.instructor}` : ''}
                  {r.hours ? ` · ${r.hours} h` : ''} · {shortDate(r.date)}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {transfers.length ? (
        <>
          <h4 style={{ marginTop: 14 }}>Traslados</h4>
          <ul className="timeline compact">
            {transfers.map(t => (
              <li key={t.id}>
                <span className="timeline-title">
                  {t.from} → {t.to}
                </span>
                <span className="muted">
                  {' '}
                  · {shortDate(t.at)}
                  {t.grade ? ` · ${t.grade}` : ''}
                  {t.note ? ` · ${t.note}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {canTransfer ? (
        moving ? (
          <form className="transferForm" onSubmit={e => void onTransfer(e)}>
            <h4 style={{ marginTop: 14 }}>Trasladar a otra escuela{targets?.organization ? ` de ${targets.organization}` : ''}</h4>
            <p className="muted" style={{ margin: '4px 0 8px' }}>
              El traslado incluye el grado, el historial, la libreta y los datos de salud y emergencia del alumno. Las notas privadas permanecen en esta escuela.
            </p>
            <div className="formGrid">
              <label className="fieldLabel">
                Escuela
                <select className="input" required value={toDojoId} onChange={e => setToDojoId(e.target.value)}>
                  <option value="" disabled>
                    Elige una escuela
                  </option>
                  {targets!.dojos.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                      {d.sameStyle ? '' : ' (otro estilo)'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fieldLabel">
                Motivo
                <input
                  className="input"
                  maxLength={300}
                  placeholder="Se cambió de comuna"
                  value={note}
                  onChange={e => setNote(e.target.value)}
                />
              </label>
            </div>
            <div className="actionBar">
              <button className="button" type="submit" disabled={saving || !toDojoId}>
                {saving ? 'Trasladando…' : 'Trasladar'}
              </button>
              <button className="button ghost" type="button" onClick={() => setMoving(false)}>
                Cancelar
              </button>
            </div>
          </form>
        ) : (
          <div className="actionBar" style={{ marginTop: 12 }}>
            <button className="button ghost small" type="button" onClick={() => setMoving(true)}>
              Trasladar a otra escuela
            </button>
          </div>
        )
      ) : null}

      {error ? <p className="alert error" style={{ marginTop: 10 }}>{error}</p> : null}
    </div>
  )
}
