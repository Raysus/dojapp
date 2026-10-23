import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/axios'
import { formatClp } from '../brand'
import { apiErrorMessage } from '../utils/apiError'

type Item = {
  id: string; school: string; title: string | null; createdAt: string; status: string;
  paymentId: string | null; gross: number; expected: number; charged: number | null;
  returned: number | null; mercadoPagoFee: number | null; schoolNet: number | null;
  refunded: number | null; observedAt: string | null; simulated: boolean;
}
type Report = { month: string; count: number; items: Item[]; summary: {
  expected: number; charged: number; returned: number; unconfirmed: number; refundUnknown: number;
} }
const amount = (n: number | null) => n === null ? 'Sin confirmar' : formatClp(n)
const currentMonth = () => {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit' }).formatToParts(new Date())
  return `${parts.find(p => p.type === 'year')!.value}-${parts.find(p => p.type === 'month')!.value}`
}
const statusLabel = (s: string) => ({ approved: 'Aprobado', PAID: 'Aprobado', PENDING: 'Pendiente', FAILED: 'Fallido', refunded: 'Devuelto', charged_back: 'Contracargo', rejected: 'Rechazado', cancelled: 'Cancelado' }[s] ?? 'En revisión')

export default function PaymentFinanceReport({ dojoId }: { dojoId?: string }) {
  const [month, setMonth] = useState(currentMonth)
  const [data, setData] = useState<Report | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [limit, setLimit] = useState(10)
  const request = useRef(0)
  const base = dojoId ? `/dojos/${dojoId}/payments/finance` : '/admin/payment-commissions'
  const load = useCallback(async () => {
    const generation = ++request.current
    setData(null); setError(null)
    try { const res = await api.get<Report>(base, { params: { month } }); if (generation === request.current) setData(res.data) }
    catch (e) { if (generation === request.current) setError(apiErrorMessage(e) ?? 'No pudimos cargar el desglose de pagos.') }
  }, [base, month])
  useEffect(() => { setLimit(10); void load(); return () => { request.current = request.current + 1 } }, [load])
  const refresh = async (id: string) => {
    setBusy(id); setError(null)
    try { await api.post(`${base}/${id}/refresh`); await load() }
    catch (e) { setError(apiErrorMessage(e) ?? 'No pudimos consultar el detalle en Mercado Pago.') }
    finally { setBusy(null) }
  }
  return <section className="card stack" aria-label="Desglose de pagos en línea">
    <h3>{dojoId ? 'Lo que recibe tu escuela' : 'Comisiones de Dojirapp'}</h3>
    <p>Operaciones creadas en el mes seleccionado, según la hora de Chile. La comisión solicitada es una estimación hasta que Mercado Pago informa el descuento. Un pago aprobado no confirma por sí solo la comisión ni un depósito bancario.</p>
    <label>Mes de creación de los pagos <input type="month" value={month} onChange={e => setMonth(e.target.value)} disabled={!!busy} /></label>
    <button type="button" className="button secondary small" onClick={() => void load()} disabled={!!busy}>Actualizar resumen</button>
    {error && <p className="alert error" role="alert">{error}</p>}
    {!data && !error && <p role="status">Cargando desglose…</p>}
    {data && <>
      <div className="stack"><p><strong>Comisión solicitada en todos los intentos:</strong> {formatClp(data.summary.expected)}</p>
        <p><strong>Comisión informada por Mercado Pago:</strong> {formatClp(data.summary.charged)}</p>
        <p><strong>Comisión devuelta informada:</strong> {formatClp(data.summary.returned)}</p>
        <p className="muted">{data.summary.unconfirmed} operaciones sin comisión confirmada. {data.summary.refundUnknown} devoluciones sin detalle de restitución de la comisión. Los totales informados solo suman datos disponibles y excluyen simulaciones.</p></div>
      {!data.count && <p>No hay operaciones de Mercado Pago creadas en este mes.</p>}
      {data.items.slice(0, limit).map(item => <details key={item.id}>
        <summary>{item.title || 'Pago en línea'} · {amount(item.gross)} · {statusLabel(item.status)}{item.simulated ? ' · Simulación' : ''}</summary>
        <div className="stack">
          {!dojoId && <p>Escuela: {item.school}</p>}
          <p>Creado: {new Date(item.createdAt).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</p>
          <dl><dt>Monto bruto</dt><dd>{amount(item.gross)}</dd>
            <dt>Comisión de Dojirapp solicitada (estimación)</dt><dd>{amount(item.expected)}</dd>
            <dt>Comisión de Dojirapp informada por Mercado Pago</dt><dd>{amount(item.charged)}</dd>
            <dt>Comisión de Mercado Pago informada</dt><dd>{amount(item.mercadoPagoFee)}</dd>
            <dt>Neto de la escuela informado por Mercado Pago</dt><dd>{amount(item.schoolNet)}</dd>
            <dt>Monto del pago devuelto</dt><dd>{amount(item.refunded)}</dd>
            <dt>Comisión de Dojirapp devuelta</dt><dd>{amount(item.returned)}</dd></dl>
          <p className="muted">El neto corresponde al dato del proveedor; no asegura que ya esté disponible o transferido al banco. Las operaciones antiguas no tienen desglose hasta consultarlo. Una devolución del pago no permite asumir cuánto de la comisión se restituyó.</p>
          {item.observedAt && <p className="muted">Última actualización: {new Date(item.observedAt).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</p>}
          {item.paymentId && <button type="button" className="button secondary small" disabled={!!busy} onClick={() => void refresh(item.id)}>{busy === item.id ? 'Consultando…' : 'Consultar detalle en Mercado Pago'}</button>}
        </div>
      </details>)}
      {limit < data.count && <button type="button" className="button secondary small" onClick={() => setLimit(n => n + 10)}>Ver más operaciones</button>}
    </>}
  </section>
}
