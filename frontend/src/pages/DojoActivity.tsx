import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import LoadingCard from '../components/ui/LoadingCard'
import PageHeader from '../components/ui/PageHeader'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import { schoolBack } from '../platform/routes'
import { listActivity, type ActivityEvent } from '../services/activity.service'

function when(iso: string) {
  return new Date(iso).toLocaleString('es-CL', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function DojoActivity() {
  const { dojoId } = useParams()
  const [events, setEvents] = useState<ActivityEvent[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    () =>
      dojoId
        ? listActivity(dojoId)
            .then(setEvents)
            .catch(e => setError(getNetworkErrorMessage(e) ?? 'No se pudo cargar la actividad.'))
        : Promise.resolve(),
    [dojoId],
  )

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="stack">
      <PageHeader
        title="Actividad"
        subtitle="Correcciones de asistencia y cambios en caja, fichas y equipo. Se guarda quién hizo el cambio y cuándo."
        back={schoolBack(dojoId)}
      />
      {error ? <div className="alert error">{error}</div> : null}
      {events === null && !error ? <LoadingCard message="Cargando la actividad…" /> : null}
      {events && !events.length ? <p className="muted">Todavía no hay cambios registrados.</p> : null}
      {events?.length ? (
        <div className="tableWrap">
          <table className="dataTable">
            <thead>
              <tr>
                <th>Cuándo</th>
                <th>Quién</th>
                <th>Qué</th>
              </tr>
            </thead>
            <tbody>
              {events.map(event => (
                <tr key={event.id}>
                  <td>{when(event.createdAt)}</td>
                  <td>{event.actor?.name ?? '—'}</td>
                  <td>{event.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  )
}
