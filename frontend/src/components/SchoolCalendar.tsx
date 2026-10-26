import { useSelectionReset } from '../hooks/useSelectionReset';
import { useNetworkStatus } from '../hooks/useNetworkStatus'
import { useEffect, useState } from 'react'
import { api } from '../api/axios'
import { apiErrorMessage } from '../utils/apiError'
import { todayInChile } from '../utils/eventFormat'
import {
  readCalendar,
  operationsPath,
  CALENDAR_CHANGED,
  type CalendarChange,
} from '../services/schoolOperations.service'
import type { ClassSlot } from '../services/schedule.service'
import VacationPeriods from './VacationPeriods'
const empty = () => ({
  date: todayInChile(),
  slotId: '',
  status: 'CANCELLED',
  startTime: '',
  endTime: '',
  replacementName: '',
  note: '',
})
export default function SchoolCalendar({
  dojoId,
  manage = false,
  slots = [],
}: {
  dojoId: string
  manage?: boolean
  slots?: ClassSlot[]
}) {
  const online = useNetworkStatus()
  const [rows, setRows] = useState<CalendarChange[] | null>(null),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('')
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0),
    [form, setForm] = useState(empty)
  useSelectionReset([dojoId, retry, online], () => {
    setRows(null);
    setError(online ? '' : 'Sin conexión: no se pueden comprobar cambios nuevos del calendario.');
  });
  useEffect(() => {
    let live = true

    if (!online) {
      return () => {
        live = false
      }
    }
    readCalendar(dojoId)
      .then((r) => {
        if (live) setRows(r)
      })
      .catch((e) => {
        if (live)
          setError(
            apiErrorMessage(e) ??
              'No se pudieron consultar los cambios de calendario.',
          )
      })
    return () => {
      live = false
    }
  }, [dojoId, retry, online])
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      setRetry((n) => n + 1)
      setNotice(
        'Calendario actualizado. Revisa las recuperaciones afectadas y avisa a las familias.',
      )
      window.dispatchEvent(
        new CustomEvent(CALENDAR_CHANGED, { detail: dojoId }),
      )
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo actualizar el calendario.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="card stack" aria-label="Cambios del calendario">
      <h3>Cambios del calendario</h3>
      <p className="muted">
        Vacaciones, feriados, clases suspendidas, horarios especiales y reemplazos. El
        horario semanal se conserva para las demás fechas. Una suspensión de
        toda la escuela tiene prioridad sobre los horarios especiales.
      </p>
      {error && <p role={online ? "alert" : "status"}>{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <VacationPeriods dojoId={dojoId} manage={manage} onSaved={() => setRetry(n => n + 1)} />
      <h4>Cambios por fecha</h4>
      {!rows && !error ? (
        <p>Consultando cambios…</p>
      ) : rows?.filter(row => !row.vacationId).length === 0 ? (
        <p>No hay cambios futuros publicados.</p>
      ) : null}
      <ul className="content-list">
        {rows?.filter(row => !row.vacationId).slice(0, open ? undefined : 3).map((row) => (
          <li key={row.id}>
            <p>
              <strong>
                {new Date(row.date + 'T12:00:00Z').toLocaleDateString('es-CL', {
                  timeZone: 'UTC',
                })}{' '}
                · {row.className}
              </strong>
            </p>
            <p>
              {row.status === 'CANCELLED'
                ? 'Clase suspendida'
                : `Horario especial${row.startTime ? ` · ${row.startTime}` : ''}${row.endTime ? `–${row.endTime}` : ''}`}
              {row.replacementName
                ? ` · Reemplazo: ${row.replacementName}`
                : ''}
            </p>
            <p>{row.note}</p>
            {manage && (
              <button
                type="button"
                className="button ghost small"
                disabled={busy || !online}
                onClick={() => {
                  if (
                    window.confirm(
                      '¿Retirar este cambio? Se aplicarán el horario semanal y los demás cambios vigentes.',
                    )
                  )
                    void run(() =>
                      api.post(
                        `${operationsPath(dojoId)}/calendar/${row.id}/withdraw`,
                      ),
                    )
                }}
              >
                Retirar este cambio
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="actionBar">
        <button
          type="button"
          className="button ghost small"
          onClick={() => setRetry((n) => n + 1)}
          disabled={busy || !online}
        >
          Actualizar calendario
        </button>
        {(manage || (rows?.filter(row => !row.vacationId).length ?? 0) > 3) && (
          <button
            type="button"
            className="button secondary small"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open
              ? 'Cerrar cambios'
              : manage
                ? 'Publicar o ver todos los cambios'
                : 'Ver todos los cambios'}
          </button>
        )}
      </div>
      {manage && open && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              await api.post(`${operationsPath(dojoId)}/calendar`, {
                date: form.date,
                slotId: form.slotId || undefined,
                status: form.status,
                note: form.note.trim(),
                ...(form.status === 'CHANGED'
                  ? {
                      startTime: form.startTime || undefined,
                      endTime: form.endTime || undefined,
                      replacementName: form.replacementName.trim() || undefined,
                    }
                  : {}),
              })
              setForm(empty())
            })
          }}
        >
          <h4>Cambio para una fecha</h4>
          <p>
            El texto y el nombre del reemplazo serán visibles para las familias.
            Los cambios de hora son para el mismo día; para reprogramar otro
            día, suspende la sesión original y coordina una recuperación.
          </p>
          <label className="fieldLabel">
            Fecha
            <input
              className="input"
              type="date"
              required
              min={todayInChile()}
              value={form.date}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  date: e.target.value,
                  slotId: '',
                  status: 'CANCELLED',
                }))
              }
            />
          </label>
          <label className="fieldLabel">
            Clase afectada
            <select
              className="input"
              value={form.slotId}
              onChange={(e) => {
                const slot = slots.find((s) => s.id === e.target.value)
                setForm((f) => ({
                  ...f,
                  slotId: e.target.value,
                  startTime: slot?.startTime ?? '',
                  endTime: slot?.endTime ?? '',
                  status: e.target.value ? f.status : 'CANCELLED',
                }))
              }}
            >
              <option value="">Todas las clases de la escuela</option>
              {slots
                .filter(
                  (s) =>
                    s.weekday ===
                    (new Date(form.date + 'T12:00:00Z').getUTCDay() || 7),
                )
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.startTime}
                  </option>
                ))}
            </select>
          </label>
          <label className="fieldLabel">
            Tipo de cambio
            <select
              className="input"
              value={form.status}
              onChange={(e) =>
                setForm((f) => ({ ...f, status: e.target.value }))
              }
            >
              <option value="CANCELLED">Suspender clases</option>
              {form.slotId && (
                <option value="CHANGED">Cambiar hora o instructor</option>
              )}
            </select>
          </label>
          {form.status === 'CHANGED' && (
            <>
              <label className="fieldLabel">
                Inicio especial
                <input
                  className="input"
                  type="time"
                  value={form.startTime}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, startTime: e.target.value }))
                  }
                />
              </label>
              <label className="fieldLabel">
                Término especial
                <input
                  className="input"
                  type="time"
                  value={form.endTime}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, endTime: e.target.value }))
                  }
                />
              </label>
              <label className="fieldLabel">
                Instructor de reemplazo (opcional)
                <input
                  className="input"
                  maxLength={120}
                  value={form.replacementName}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, replacementName: e.target.value }))
                  }
                />
              </label>
            </>
          )}
          <label className="fieldLabel">
            Explicación para las familias
            <textarea
              className="input"
              minLength={3}
              maxLength={280}
              required
              value={form.note}
              onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
            />
          </label>
          <p className="muted">
            Una suspensión no borra asistencias ni cancela automáticamente las
            recuperaciones guardadas. Revisa las reservas afectadas. Los nuevos
            recordatorios de clase usarán el calendario actualizado.
          </p>
          <button type="submit" className="button" disabled={busy || !online}>
            {busy ? 'Publicando…' : 'Publicar cambio de calendario'}
          </button>
        </form>
      )}
    </section>
  )
}
