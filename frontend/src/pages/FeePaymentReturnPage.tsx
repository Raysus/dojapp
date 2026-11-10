import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { formatClp } from '../brand'
import LoadingCard from '../components/ui/LoadingCard'
import PageHeader from '../components/ui/PageHeader'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import { syncFeeCheckout, syncFeeMandate, type FeeCheckoutResult } from '../services/fees.service'

const POLL_EVERY_MS = 4000
const POLL_TIMES = 5

/** Where Mercado Pago sends the family back after paying a monthly fee. */
export default function FeePaymentReturnPage() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const checkoutId = params.get("pago");
  const mandateId = params.get("cobro");
  const [result, setResult] = useState<FeeCheckoutResult | null>(null);
  const [mandate, setMandate] = useState<
    "PENDING" | "AUTHORIZED" | "CANCELLED" | null
  >(null);
  const [familyReturn, setFamilyReturn] = useState<{
    studentId: string;
    dojoId: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!checkoutId) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = async (attempt: number) => {
      try {
        const next = await syncFeeCheckout(checkoutId);
        if (!alive) return;
        setResult(next);
        setFamilyReturn(next.familyReturn ?? null);
        if (next.status === "PENDING" && attempt < POLL_TIMES) {
          timer = setTimeout(() => void check(attempt + 1), POLL_EVERY_MS);
        }
      } catch (e) {
        if (alive) setError(getNetworkErrorMessage(e) ?? 'No pudimos revisar el pago.')
      }
    }
    void check(1)
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
    }
  }, [checkoutId])

  useEffect(() => {
    if (!mandateId) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = async (attempt: number) => {
      try {
        const next = await syncFeeMandate(mandateId);
        if (!alive) return;
        setMandate(next.status);
        setFamilyReturn(next.familyReturn ?? null);
        if (next.status === "PENDING" && attempt < POLL_TIMES) {
          timer = setTimeout(() => void check(attempt + 1), POLL_EVERY_MS);
        }
      } catch (e) {
        if (alive) setError(getNetworkErrorMessage(e) ?? 'No pudimos revisar la autorización.')
      }
    }
    void check(1)
    return () => {
      alive = false
      if (timer) clearTimeout(timer)
    }
  }, [mandateId])

  const home = result?.familySummaryDojoId
    ? `/familia?${new URLSearchParams({ dojo: result.familySummaryDojoId, ver: 'pagos', resumen: '1' })}`
    : familyReturn
    ? `/familia?hijo=${familyReturn.studentId}&dojo=${familyReturn.dojoId}&ver=pagos`
    : user?.role === "GUARDIAN"
      ? "/familia?ver=pagos"
      : user?.role === "STUDENT" ? "/student/gestiones" : "/";
  const returnsToPayments = Boolean(familyReturn) || user?.role === 'GUARDIAN' || user?.role === 'STUDENT';
  const back = (
    <Link className="button" to={home}>
      {result?.familySummaryDojoId ? 'Volver a pagos de la familia' : returnsToPayments ? 'Volver a pagos' : 'Volver al inicio'}
    </Link>
  )
  const header = <PageHeader title="Resultado del pago" back={{ to: home, label: returnsToPayments ? 'Pagos' : 'Inicio' }} />

  if (mandateId) {
    return (
      <div className="stack">
        {header}
        {error ? <div className="alert error">{error}</div> : null}
        {!mandate && !error ? <LoadingCard message="Revisando la autorización…" /> : null}
        {mandate === 'AUTHORIZED' ? (
          <section className="card stack">
            <h3>Cobro automático activo</h3>
            <p>Mercado Pago cobrará la mensualidad cada mes. Puedes cancelarlo cuando quieras desde tu mensualidad.</p>
            {back}
          </section>
        ) : mandate === 'PENDING' ? (
          <section className="card stack">
            <h3>La autorización está en proceso</h3>
            <p>Cuando Mercado Pago la confirme, el cobro automático queda activo.</p>
            {back}
          </section>
        ) : mandate === 'CANCELLED' ? (
          <section className="card stack">
            <h3>No se autorizó el cobro</h3>
            <p>El proveedor no confirmó el pago. Si ves un cargo en tu banco, consulta a la escuela con la referencia antes de volver a pagar.</p>
            {back}
          </section>
        ) : null}
      </div>
    )
  }

  if (!checkoutId || error) {
    return (
      <div className="stack">
        {header}
        <div className="alert error">{error ?? 'No encontramos este pago.'}</div>
        {back}
      </div>
    )
  }

  if (!result) {
    return (
      <div className="stack">
        {header}
        <LoadingCard message="Revisando tu pago…" />
      </div>
    )
  }

  const what = result.title || `la mensualidad${result.period ? ` de ${result.period}` : ''}`
  const provider = result.provider === 'TUU' ? 'Pago en línea' : 'Mercado Pago'
  const inReview = result.paymentStatus === 'completed_requires_review'
  const canPrintReceipt = result.status === 'PAID' && !result.testMode && !inReview

  return (
    <div className="stack">
      {header}
      <section className="card stack">
        {inReview ? (<><h3>Pago en revisión</h3><p>Hay una diferencia, una devolución o una confirmación adicional que la escuela debe conciliar. Conserva la referencia y evita repetir el pago.</p></>) : result.testMode && result.status === 'PAID' ? (<><h3>Simulación completada</h3><p>Este intento era de prueba. No se abonó dinero a la escuela ni se marcó la deuda como pagada.</p></>) : result.status === 'PAID' ? (
          <>
            <h3>¡Pago recibido!</h3>
            <p>
              Pagaste {what} ({formatClp(result.amountCents)}). La escuela recibió la confirmación del proveedor.
            </p>
          </>
        ) : result.status === 'PENDING' ? (
          <>
            <h3>Tu pago está en proceso</h3>
            <p>{provider} aún no ha confirmado el resultado. La escuela actualizará el cobro cuando llegue su notificación. Evita repetir el pago mientras esté pendiente.</p>
          </>
        ) : (
          <>
            <h3>El pago no se completó</h3>
            <p>El proveedor no confirmó el pago. Si ves un cargo en tu banco, consulta a la escuela con la referencia antes de volver a pagar.</p>
          </>
        )}
        {result.reference ? <p className="muted">Referencia {provider}: {result.reference}</p> : null}
        {result.testMode ? <p className="muted">Ambiente de prueba · sin abono en Caja.</p> : null}
        {canPrintReceipt ? (
          <>
            {!!result.allocations?.length && <section aria-label="Detalle por alumno">
              <h4>Detalle por alumno</h4>
              <ul className="content-list">{result.allocations.map(item => <li key={item.id}>
                <strong>{item.studentName}</strong> · {item.title} · {formatClp(item.amountCents)}
              </li>)}</ul>
            </section>}
            <p className="muted">Comprobante informativo del pago registrado en Dojirapp. Para el documento tributario, consulta a tu escuela.</p>
            <button className="button secondary" onClick={() => window.print()}>Imprimir comprobante</button>
          </>
        ) : null}
        {back}
      </section>
    </div>
  )
}
