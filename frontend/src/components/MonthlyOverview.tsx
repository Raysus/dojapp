import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/axios'
import { formatClp } from '../brand'
import { apiErrorMessage } from '../utils/apiError'
type Overview = { month: string; generatedAt: string; students: number;
  attendance: { recorded: number; present: number; percentage: number | null; withoutRecords: number; followUp: Array<{ id: string; name: string; percentage: number; recorded: number }> };
  payments: { pending: number; pendingCount: number; overdue: number; received: number };
  pendingExams: Array<{ studentId: string; name: string; grade: string | null }>;
}
function monthInChile() {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit' }).formatToParts(new Date())
  return `${parts.find(p => p.type === 'year')!.value}-${parts.find(p => p.type === 'month')!.value}`
}
export default function MonthlyOverview({ dojoId }: { dojoId: string }) {
  const [open, setOpen] = useState(false), [month, setMonth] = useState(monthInChile), [retry, setRetry] = useState(0)
  const [data, setData] = useState<Overview | null>(null), [error, setError] = useState('')
  useEffect(() => {
    let live = true; setData(null); setError('')
    if (open) api.get<Overview>(`/dojos/${dojoId}/monthly-overview`, { params: { month } }).then(r => { if (live) setData(r.data) }).catch(e => { if (live) setError(apiErrorMessage(e) ?? 'No se pudo cargar el resumen.') })
    return () => { live = false }
  }, [dojoId, month, open, retry])
  return <section className="card stack" aria-label="Resumen mensual de la escuela">
    <button type="button" className="button secondary" aria-expanded={open} onClick={() => setOpen(v => !v)}>Resumen del mes</button>
    {open && <>
      <label className="fieldLabel">Mes<input type="month" className="input" value={month} onChange={e => setMonth(e.target.value)} /></label>
      <button className="button ghost small" type="button" onClick={() => setRetry(n => n + 1)}>Actualizar resumen mensual</button>
      {error ? <p role="alert">{error}</p> : !data ? <p role="status">Cargando resumen…</p> : <>
        <p>{data.students} alumnos con matrícula actual. Actualizado: {new Date(data.generatedAt).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}.</p>
        <h3>Asistencia registrada</h3>
        <p>{data.attendance.percentage === null ? 'Sin registros computables' : `${data.attendance.percentage}% de asistencia`} · {data.attendance.present}/{data.attendance.recorded} registros. {data.attendance.withoutRecords} alumnos sin registros computables.</p>
        <p className="muted">Solo días completos del mes, sin duplicar totales del día y registros por clase. Las ausencias justificadas no bajan el porcentaje. No tener lista no equivale a faltar. Las matrículas actuales determinan qué alumnos se incluyen.</p>
        <h3>Alumnos que conviene acompañar</h3>
        <p className="muted">Menos de 60% de asistencia con al menos cuatro registros computables en el mes.</p>
        {!data.attendance.followUp.length ? <p>No hay alertas con estos criterios.</p> : <ul>{data.attendance.followUp.map(s => <li key={s.id}><Link className="link" to={`/dojos/${dojoId}/students/${s.id}`}>{s.name}</Link> · {s.percentage}%</li>)}</ul>}
        <Link className="link" to={`/dojos/${dojoId}/seguimiento`}>Abrir seguimiento</Link>
        <h3>Pagos</h3>
        <p>Saldos actuales de mensualidades del mes: {formatClp(data.payments.pending)} · {data.payments.pendingCount} cobros pendientes, {data.payments.overdue} vencidos hoy.</p>
        <p>Pagos de alumnos marcados como recibidos en Caja durante el mes: {formatClp(data.payments.received)}.</p>
        <p className="muted">Son importes brutos registrados en Caja. No representan depósitos bancarios, ingresos netos ni un cierre contable histórico; los saldos pueden cambiar con abonos y descuentos.</p>
        <Link className="link" to={`/dojos/${dojoId}/mensualidades`}>Revisar mensualidades</Link>
        <h3>Convocatorias a examen pendientes actualmente</h3>
        {!data.pendingExams.length ? <p>No hay convocatorias pendientes de alumnos actuales.</p> : <ul>{data.pendingExams.map((s, i) => <li key={`${s.studentId}:${i}`}>{s.name}{s.grade ? ` · ${s.grade}` : ''}</li>)}</ul>}
        <p className="muted">No implica una fecha de examen confirmada ni se limita al mes seleccionado.</p>
        <Link className="link" to={`/dojos/${dojoId}/exams`}>Revisar exámenes</Link>
      </>}
    </>}
  </section>
}
