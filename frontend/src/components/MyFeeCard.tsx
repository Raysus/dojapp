import { useState } from 'react';
import { formatClp } from '../brand';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { cancelFeeMandate, startFeeMandate, type MyFee } from '../services/fees.service';
import { apiErrorMessage } from '../utils/apiError';
import PayDueButton from './PayDueButton';

function formatDay(value: string) {
  return new Date(`${value}T12:00:00.000Z`).toLocaleDateString('es-CL', {
    day: 'numeric',
    month: 'short',
  });
}

export default function MyFeeCard({ fee, title, studentId }: { fee: MyFee; title: string; studentId?: string }) {
  const amount = fee.amountCents ?? 0;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoPay, setAutoPay] = useState(fee.autoPay ?? null);

  const authorize = async () => {
    if (!studentId) return;
    setBusy(true);
    setError(null);
    try {
      const { url } = await startFeeMandate(fee.dojoId, studentId);
      window.location.assign(url);
    } catch (e) {
      setError(apiErrorMessage(e) ?? getNetworkErrorMessage(e) ?? 'No pudimos abrir Mercado Pago.');
      setBusy(false);
    }
  };

  const stop = async () => {
    if (!studentId) return;
    if (!window.confirm('¿Cancelar el cobro automático? Las próximas mensualidades no se cobrarán solas.')) return;
    setBusy(true);
    setError(null);
    try {
      await cancelFeeMandate(fee.dojoId, studentId);
      setAutoPay(null);
    } catch (e) {
      setError(apiErrorMessage(e) ?? getNetworkErrorMessage(e) ?? 'No se pudo cancelar.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card stack">
      <h3>{title}</h3>
      <div className="cashMove-main">
        <span className="cashMove-title">{amount ? `${formatClp(amount)} al mes` : fee.dues.length ? 'Cobros de la escuela' : 'Sin cobro'}</span>
        <span className="muted cashMove-meta">
          {[fee.plan?.name, fee.agreement ? `${fee.agreement.name} (${fee.agreement.label})` : null]
            .filter(Boolean)
            .join(' · ')}
          {amount ? ` · se paga hasta el día ${fee.dueDay}` : ''}
        </span>
      </div>
      {fee.dues.length ? (
        <ul className="cashMoves">
          {fee.dues.map(due => (
            <li key={due.id} className="cashMove">
              <div className="cashMove-main">
                <span className="cashMove-title">{due.label.replace(/^./, c => c.toUpperCase())}</span>
                {due.dueOn && due.status === 'PENDING' ? (
                  <span className="muted cashMove-meta">Vence {formatDay(due.dueOn)}</span>
                ) : null}
              </div>
              <div className="cashMove-side">
                <span className="cashAmount">{formatClp(due.amountCents)}</span>
                {due.status === 'PAID' ? (
                  <span className="pill pill-ready">Pagada</span>
                ) : due.overdue ? (
                  <span className="pill pill-inactive">Vencida</span>
                ) : (
                  <span className="pill">Pendiente</span>
                )}
              </div>
              {due.receipt ? <p className="muted" style={{ fontSize: 12 }}>Comprobante {due.receipt.provider === 'TUU' ? 'Tuu' : 'Mercado Pago'} · {due.receipt.reference} · {new Date(due.receipt.paidAt).toLocaleDateString('es-CL')}</p> : null}
              {fee.onlinePayment &&
              fee.canPay !== false &&
              due.status === "PENDING" ? (
                <div className="cashMove-actions">
                  {(fee.paymentProviders ?? ['MERCADOPAGO']).map(provider => <PayDueButton key={provider} dueId={due.id} provider={provider} testMode={provider === 'TUU' && fee.tuuTestMode} label={!fee.paymentProviders ? 'Pagar' : provider === 'TUU' ? (fee.tuuTestMode ? 'Simular con Tuu' : 'Pagar con Tuu') : 'Pagar con Mercado Pago'} />)}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {fee.canPay === false ? (
        <p className="muted">
          Los pagos los gestiona el apoderado responsable. Puedes consultar aquí
          el estado de las mensualidades.
        </p>
      ) : null}
      {error ? <div className="alert error">{error}</div> : null}
      {(fee.autoPayAvailable ?? fee.onlinePayment) &&
      (fee.canPay !== false || (fee.canManageMandate && autoPay)) &&
      studentId &&
      amount > 0 ? (
        autoPay ? (
          <div className="formActions">
            <span className="muted">
              Cobro automático{" "}
              {autoPay.status === "AUTHORIZED" ? "activo" : "en autorización"} ·{" "}
              {formatClp(autoPay.amountCents)} al mes
            </span>
            <button
              className="button ghost small"
              type="button"
              disabled={busy || fee.canManageMandate === false}
              onClick={() => void stop()}
            >
              Cancelar cobro automático
            </button>
          </div>
        ) : (
          <button className="button secondary" type="button" disabled={busy} onClick={() => void authorize()}>
            {busy ? 'Abriendo Mercado Pago…' : 'Autorizar cobro automático'}
          </button>
        )
      ) : null}
      <p className="muted" style={{ fontSize: 13 }}>
        {fee.onlinePayment
          ? 'Puedes pagar aquí con los proveedores habilitados o directo a la escuela. Conserva la referencia del pago. Si algo no cuadra, habla con tu profesor.'
          : 'El pago se hace directo a la escuela. Si algo no cuadra, habla con tu profesor.'}
      </p>
    </div>
  );
}
