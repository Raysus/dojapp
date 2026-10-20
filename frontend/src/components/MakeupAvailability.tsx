import { useEffect, useState } from 'react'
import { api } from '../api/axios'
import { apiErrorMessage } from '../utils/apiError'
type Availability = { checkedAt: string; items: Array<{ id: string; name: string; startTime: string; endTime: string | null; available: number | null; waiting: number; alreadyAssigned: boolean }> }
export default function MakeupAvailability({ dojoId, studentId, date, online, onSelect }: { dojoId: string; studentId?: string; date: string; online: boolean; onSelect: (id: string, label: string) => void }) {
  const [data, setData] = useState<Availability | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let live = true; setData(null); setError('')
    if (date && online) api.get<Availability>(`/dojos/${dojoId}/class-requests/availability`, { params: { date, studentId } })
      .then(r => { if (live) setData(r.data) }).catch(e => { if (live) setError(apiErrorMessage(e) ?? 'No se pudieron consultar los cupos.') })
    return () => { live = false }
  }, [dojoId, studentId, date, online, retry])
  if (!date) return null
  return <div className="stack" aria-label="Cupos de recuperación">
    <strong>Cupos para la fecha elegida</strong>
    <p className="muted">Consulta orientativa: no reserva un lugar. El instructor debe justificar la ausencia y confirmar la recuperación. Si se llena la clase, las solicitudes justificadas avanzan por orden de espera. Los alumnos asignados conservan su lugar.</p>
    {!online ? <p>Sin conexión: no podemos confirmar cupos actuales.</p> : <>
      <button className="button ghost small" type="button" onClick={() => setRetry(n => n + 1)}>Actualizar cupos</button>
      {error ? <p role="alert">{error}</p> : !data ? <p role="status">Consultando cupos…</p> : <>
        <p className="muted">Consulta del {new Date(data.checkedAt).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}.</p>
        {!data.items.length && <p>No hay clases futuras del horario para esta fecha.</p>}
        <ul className="content-list">{data.items.map(item => <li key={item.id}>
          <p><strong>{item.name}</strong> · {item.startTime}{item.endTime ? `–${item.endTime}` : ''}</p>
          <p>{item.alreadyAssigned ? 'Ya tiene un lugar asignado en esta clase.' : item.available === null ? 'Sin límite de cupos configurado.' : item.available === 0 ? 'Sin cupos libres; la recuperación puede quedar en espera.' : `${item.available} cupos libres.`} {item.waiting} recuperaciones justificadas en espera.</p>
          <button className="button secondary small" type="button" onClick={() => onSelect(item.id, `${item.name} · ${item.startTime}`)}>Elegir {item.name} · {item.startTime}</button>
        </li>)}</ul>
      </>}
    </>}
  </div>
}
