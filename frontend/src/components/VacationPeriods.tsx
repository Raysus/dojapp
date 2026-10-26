import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useNetworkStatus } from '../hooks/useNetworkStatus'
import { useSelectionReset } from '../hooks/useSelectionReset'
import {
  CALENDAR_CHANGED,
  createVacationPeriod,
  readVacationPeriods,
  updateVacationPeriod,
  withdrawVacationPeriod,
  type VacationPeriod,
  type VacationPeriodInput,
} from '../services/schoolOperations.service'
import { apiErrorMessage } from '../utils/apiError'
import { todayInChile } from '../utils/eventFormat'

const emptyForm = (): VacationPeriodInput => ({ startDate: '', endDate: '', note: '' })
const dateLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('es-CL', { timeZone: 'UTC' })

export default function VacationPeriods({ dojoId, manage, onSaved }: {
  dojoId: string
  manage: boolean
  onSaved: () => void
}) {
  const online = useNetworkStatus()
  const id = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const [rows, setRows] = useState<VacationPeriod[] | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<VacationPeriod | null>(null)
  const [form, setForm] = useState(emptyForm)
  const today = todayInChile()
  const maxDate = new Date(new Date(today).getTime() + 366 * 86400000).toISOString().slice(0, 10)
  const alreadyStarted = Boolean(editing && editing.startDate < today)

  useSelectionReset([dojoId], () => {
    setRows(null)
    setError('')
    setNotice('')
    setOpen(false)
    setEditing(null)
    setForm(emptyForm())
  })
  useEffect(() => {
    let live = true
    if (online) {
      readVacationPeriods(dojoId).then(result => {
        if (live) setRows(result)
      }).catch(e => {
        if (live) setError(apiErrorMessage(e) ?? 'No se pudieron consultar las vacaciones. Vuelve a intentarlo.')
      })
    }
    return () => { live = false }
  }, [dojoId, online, retry])

  const run = async (action: () => Promise<unknown>, message: string) => {
    if (busy || !online) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      setEditing(null)
      setForm(emptyForm())
      setOpen(false)
      setNotice(message)
      setRetry(n => n + 1)
      window.dispatchEvent(new CustomEvent(CALENDAR_CHANGED, { detail: dojoId }))
      onSaved()
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo guardar el período. Actualiza la lista antes de volver a intentarlo.')
    } finally {
      setBusy(false)
    }
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (form.endDate < form.startDate || form.note.trim().length < 3) {
      setError('Revisa las fechas y escribe un motivo de al menos tres caracteres.')
      return
    }
    const input = { ...form, note: form.note.trim() }
    void run(
      () => editing
        ? updateVacationPeriod(dojoId, editing.id, input, editing.version)
        : createVacationPeriod(dojoId, input),
      'Período guardado. El calendario de clases ya refleja el receso. Revisa las recuperaciones y avisa a las familias.',
    )
  }

  return <section className="stack" aria-labelledby={`${id}-title`}>
    <h4 id={`${id}-title`}>Vacaciones y recesos</h4>
    <p className="muted">Períodos sin clases para toda la escuela. Las fechas de inicio y término están incluidas; el horario semanal se retoma al finalizar.</p>
    {!online ? <p role="status">Sin conexión: no se pueden comprobar ni modificar los períodos de vacaciones.</p> : null}
    {error ? <p role="alert">{error}</p> : null}
    {notice ? <p role="status">{notice}</p> : null}
    {online && !rows && !error ? <p>Consultando vacaciones…</p> : null}
    {rows?.length === 0 ? <p>No hay períodos de vacaciones vigentes o futuros.</p> : null}
    <ul className="content-list">
      {rows?.map(row => <li key={row.id}>
        <p><strong>{dateLabel(row.startDate)} al {dateLabel(row.endDate)}</strong></p>
        <p>{row.note}</p>
        {manage ? <div className="actionBar">
          <button className="button secondary small" type="button" disabled={busy || !online} onClick={() => {
            setEditing(row)
            setForm({ startDate: row.startDate, endDate: row.endDate, note: row.note })
            setOpen(true)
            setError('')
            setNotice('')
            requestAnimationFrame(() => formRef.current?.scrollIntoView?.({ block: 'nearest' }))
          }}>Editar período</button>
          <button className="button ghost small" type="button" disabled={busy || !online} onClick={() => {
            if (window.confirm('¿Retirar este período desde hoy? Se conservará el historial y seguirán vigentes las demás suspensiones.')) {
              void run(() => withdrawVacationPeriod(dojoId, row.id, row.version), 'Período retirado desde hoy. Revisa el calendario y avisa a las familias.')
            }
          }}>Retirar período</button>
        </div> : null}
      </li>)}
    </ul>
    <div className="actionBar">
      <button className="button ghost small" type="button" disabled={busy || !online} onClick={() => {
        if (open && !window.confirm('¿Descartar la edición y cargar los períodos actuales? Los cambios sin guardar se perderán.')) return
        setOpen(false)
        setEditing(null)
        setForm(emptyForm())
        setError('')
        setRetry(n => n + 1)
      }}>Actualizar períodos</button>
      {manage && !open ? <button className="button secondary small" type="button" disabled={busy || !online} onClick={() => {
        setEditing(null)
        setForm(emptyForm())
        setOpen(true)
        setError('')
        setNotice('')
      }}>Agregar vacaciones o receso</button> : null}
    </div>
    {manage && open ? <form ref={formRef} className="stack" onSubmit={submit} aria-label={editing ? 'Editar período de vacaciones' : 'Nuevo período de vacaciones'}>
      <h4>{editing ? 'Editar período' : 'Nuevo período'}</h4>
      <label className="fieldLabel">Inicio del receso<input className="input" type="date" required disabled={busy || !online} min={alreadyStarted ? editing!.startDate : today} max={maxDate} readOnly={alreadyStarted} value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} /></label>
      <label className="fieldLabel">Término del receso<input className="input" type="date" required disabled={busy || !online} min={form.startDate > today ? form.startDate : today} max={maxDate} value={form.endDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} /></label>
      {alreadyStarted ? <p className="muted">El período ya comenzó. Puedes ajustar su término; el inicio se conserva para mantener el historial.</p> : null}
      <label className="fieldLabel">Motivo visible para las familias<textarea className="input" required disabled={busy || !online} minLength={3} maxLength={280} value={form.note} placeholder="Ej. Vacaciones de verano" onChange={e => setForm(f => ({ ...f, note: e.target.value }))} /></label>
      <p className="muted">El receso suspende las clases habituales. No modifica pagos ni eventos independientes y no elimina asistencias. Revisa las recuperaciones y reservas ya confirmadas.</p>
      <div className="actionBar">
        <button className="button" type="submit" disabled={busy || !online}>{busy ? 'Guardando…' : 'Guardar período'}</button>
        <button className="button ghost" type="button" disabled={busy} onClick={() => { setOpen(false); setEditing(null); setForm(emptyForm()) }}>Cancelar edición</button>
      </div>
    </form> : null}
  </section>
}
