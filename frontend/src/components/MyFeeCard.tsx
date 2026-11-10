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

type Props = { fee: MyFee; title: string; studentId?: string };
export default function MyFeeCard(props: Props) {
  return <FeeContent key={`${props.studentId}:${props.fee.dojoId}:${props.fee.autoPay?.id}:${props.fee.autoPay?.status}`} {...props} />;
}
function FeeContent({ fee, title, studentId }: Props) {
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
    if (!window.confirm('¿Cancelar el cobro automático? Las próximas mensualidades deberán pagarse manualmente.')) return;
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
      {fee.canPay === false && <p className="muted">Pagos de solo consulta. Los gestiona el apoderado responsable.</p>}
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
          {fee.dues.map(due => {
            const automatic = Boolean(due.period && autoPay && due.status === 'PENDING');
            return (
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
              {due.receipt ? <p className="muted" style={{ fontSize: 12 }}>Comprobante {due.receipt.provider === 'TUU' ? 'Pago en línea' : 'Mercado Pago'} · {due.receipt.reference} · {new Date(due.receipt.paidAt).toLocaleDateString('es-CL')}</p> : null}
              {automatic ? <p className="muted">{autoPay?.status === 'AUTHORIZED' ? 'Se cobrará automáticamente.' : 'El cobro automático está en autorización.'}</p> : fee.onlinePayment &&
              fee.canPay !== false &&
              due.status === "PENDING" ? (
                <div className="cashMove-actions">
                  {(fee.paymentProviders ?? ['MERCADOPAGO']).filter(provider => provider !== 'TUU').map(provider => <PayDueButton key={provider} dueId={due.id} provider={provider} label={!fee.paymentProviders ? 'Pagar' : 'Pagar con Mercado Pago'} />)}
                </div>
              ) : null}
            </li>
          )})}
        </ul>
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
      {fee.canPay !== false && <p className="muted" style={{ fontSize: 13 }}>
        {fee.onlinePayment
          ? 'Puedes pagar mediante los proveedores habilitados o directamente a la escuela. Conserva la referencia del pago y consulta con tu profesor si detectas diferencias.'
          : 'El pago se realiza directamente a la escuela. Consulta con tu profesor si detectas diferencias en el cobro.'}
      </p>}
    </div>
  );
}
