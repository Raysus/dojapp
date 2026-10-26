import { useSelectionReset } from '../hooks/useSelectionReset';
import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/axios'
import { formatClp } from '../brand'
import { apiErrorMessage } from '../utils/apiError'
import '../styles/payment-settings.css'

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
  const [loading, setLoading] = useState(false)
  const request = useRef(0)
  const base = dojoId ? `/dojos/${dojoId}/payments/finance` : '/admin/payment-commissions'
  const load = useCallback(async () => {
    const generation = ++request.current

    try { const res = await api.get<Report>(base, { params: { month } }); if (generation === request.current) setData(res.data) }
    catch (e) { if (generation === request.current) setError(apiErrorMessage(e) ?? 'No se pudo cargar el resumen de pagos.') }
    finally { if (generation === request.current) setLoading(false) }
  }, [base, month])
  useSelectionReset([load], () => {
    setLimit(10);
  });
  useSelectionReset([load], () => {
    setData(null);
    setError(null);
    setLoading(true);
  });
  useEffect(() => {  void Promise.resolve().then(load); return () => { request.current = request.current + 1 } }, [load])
  const refresh = async (id: string) => {
    setBusy(id); setError(null)
    try { await api.post(`${base}/${id}/refresh`); await load() }
    catch (e) { setError(apiErrorMessage(e) ?? 'No se pudo consultar el detalle en Mercado Pago.') }
    finally { setBusy(null) }
  }
  return <section className="card stack paymentFinanceReport" aria-label="Desglose de pagos en línea">
    <header className="paymentSettingsHeader">
      <h3>{dojoId ? 'Resumen de pagos y comisiones' : 'Comisiones de Dojirapp'}</h3>
      <p>Consulta las operaciones creadas en el mes seleccionado y las comisiones informadas por Mercado Pago.</p>
    </header>
    <div className="paymentReportFilter">
      <label className="fieldLabel">Mes de las operaciones
        <input className="input" type="month" value={month} onChange={e => setMonth(e.target.value)} disabled={!!busy || loading} aria-label="Mes de las operaciones" />
      </label>
      <button type="button" className="button secondary" onClick={() => void load()} disabled={!!busy || loading}>{loading ? 'Actualizando…' : 'Actualizar resumen'}</button>
    </div>
    {error && <p className="alert error" role="alert">{error}</p>}
    {!data && !error && <p role="status">Cargando desglose…</p>}
    {data && <>
      <dl className="paymentSummaryGrid">
        <div><dt>Comisión de Dojirapp solicitada</dt><dd>{formatClp(data.summary.expected)}</dd><dd className="paymentSummaryDescription">Estimación de todos los intentos de pago.</dd></div>
        <div><dt>Comisión de Dojirapp confirmada</dt><dd>{formatClp(data.summary.charged)}</dd><dd className="paymentSummaryDescription">Monto informado por Mercado Pago.</dd></div>
        <div><dt>Comisión de Dojirapp devuelta</dt><dd>{formatClp(data.summary.returned)}</dd><dd className="paymentSummaryDescription">Devoluciones de comisión confirmadas.</dd></div>
      </dl>
      {(data.summary.unconfirmed > 0 || data.summary.refundUnknown > 0) && <p className="paymentReportNotice" role="status">
        {data.summary.unconfirmed > 0 ? `${data.summary.unconfirmed} operaciones con comisión pendiente de confirmar. ` : ''}
        {data.summary.refundUnknown > 0 ? `${data.summary.refundUnknown} devoluciones de pago con comisión pendiente de confirmar.` : ''}
      </p>}
      {!data.count && <p className="paymentReportEmpty">No se registran operaciones de Mercado Pago en este mes.</p>}
      {data.items.slice(0, limit).map(item => <details className="paymentOperation" key={item.id}>
        <summary><span>{item.title || 'Pago en línea'}<small>{statusLabel(item.status)}{item.simulated ? ' · Simulación' : ''}</small></span><strong>{amount(item.gross)}</strong></summary>
        <div className="stack paymentOperationBody">
          {!dojoId && <p>Escuela: {item.school}</p>}
          <p>Creado: {new Date(item.createdAt).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</p>
          <dl className="paymentOperationBreakdown"><div><dt>Monto bruto</dt><dd>{amount(item.gross)}</dd></div>
            <div><dt>Comisión de Dojirapp solicitada (estimación)</dt><dd>{amount(item.expected)}</dd></div>
            <div><dt>Comisión de Dojirapp confirmada</dt><dd>{amount(item.charged)}</dd></div>
            <div><dt>Comisión de Mercado Pago</dt><dd>{amount(item.mercadoPagoFee)}</dd></div>
            <div><dt>Monto neto de la escuela</dt><dd>{amount(item.schoolNet)}</dd></div>
            <div><dt>Monto del pago devuelto</dt><dd>{amount(item.refunded)}</dd></div>
            <div><dt>Comisión de Dojirapp devuelta</dt><dd>{amount(item.returned)}</dd></div></dl>
          {item.observedAt && <p className="muted">Última actualización: {new Date(item.observedAt).toLocaleString('es-CL', { timeZone: 'America/Santiago' })}</p>}
          {item.paymentId && <button type="button" className="button secondary small" disabled={!!busy} onClick={() => void refresh(item.id)}>{busy === item.id ? 'Consultando…' : 'Consultar detalle en Mercado Pago'}</button>}
        </div>
      </details>)}
      {limit < data.count && <button type="button" className="button secondary small" onClick={() => setLimit(n => n + 10)}>Ver más operaciones</button>}
    </>}
    <details className="paymentHelp">
      <summary>Cómo interpretar el resumen</summary>
      <div className="stack">
        <p>El mes se calcula según la hora de Chile. La comisión solicitada incluye todos los intentos de pago; es una estimación hasta que Mercado Pago confirma el descuento.</p>
        <p>Los montos confirmados incluyen únicamente los datos disponibles del proveedor y excluyen simulaciones. Las operaciones antiguas pueden requerir una consulta de detalle.</p>
        <p>El monto neto informado no confirma que el dinero esté disponible o transferido al banco. Una devolución del pago tampoco confirma, por sí sola, la devolución de sus comisiones.</p>
      </div>
    </details>
  </section>
}
