import { useState } from 'react';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { startFeeCheckout } from '../services/fees.service';

/** Sends the student or guardian to Mercado Pago to pay one pending monthly fee. */
export default function PayDueButton({ dueId, label = 'Pagar' }: { dueId: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pay = async () => {
    setBusy(true);
    setError(null);
    try {
      const { url } = await startFeeCheckout(dueId);
      window.location.assign(url);
    } catch (e) {
      setError(getNetworkErrorMessage(e) ?? 'No pudimos abrir Mercado Pago. Intenta de nuevo.');
      setBusy(false);
    }
  };

  return (
    <>
      <button className="button small" type="button" onClick={pay} disabled={busy}>
        {busy ? 'Abriendo…' : label}
      </button>
      {error ? (
        <span className="muted" role="alert" style={{ fontSize: 13 }}>
          {error}
        </span>
      ) : null}
    </>
  );
}
