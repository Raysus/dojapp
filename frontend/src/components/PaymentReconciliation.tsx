import { useSelectionReset } from '../hooks/useSelectionReset';
import { useEffect, useState } from "react";
import { api } from "../api/axios";
import { familyError, money } from "../services/family-operations.service";
type Attempt = {
  id: string;
  title: string;
  amountCents: number;
  status: string;
  paymentStatus: string | null;
  createdAt: string;
  canCloseLink: boolean;
  provider: string;
};
export default function PaymentReconciliation({ dojoId }: { dojoId: string }) {
  const [rows, setRows] = useState<Attempt[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  useSelectionReset([dojoId, retry], () => {
    setRows(null);
    setError('');
    setNotice('');
  });
  useEffect(() => {
    let live = true;

    api
      .get<Attempt[]>(`/dojos/${dojoId}/payments/reconciliation`)
      .then((r) => {
        if (live) setRows(r.data);
      })
      .catch((e) => {
        if (live) setError(familyError(e));
      });
    return () => {
      live = false;
    };
  }, [dojoId, retry]);
  async function verify(row: Attempt, close = false) {
    if (
      close &&
      !window.confirm(
        "¿Solicitar el cierre de este enlace de pago? Los cobros seguirán protegidos hasta verificar el vencimiento y que no haya pagos en proceso.",
      )
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data } = await api.post<{ message: string }>(
        `/dojos/${dojoId}/payments/reconciliation/${row.id}/${close ? "close-link" : "verify"}`,
      );
      setNotice(data.message);
      const refreshed = await api.get<Attempt[]>(
        `/dojos/${dojoId}/payments/reconciliation`,
      );
      setRows(refreshed.data);
    } catch (e) {
      setError(familyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card stack" aria-label="Conciliación de pagos">
      <h3>Revisar pagos en línea</h3>
      <p className="muted">
        Consulta el resultado antes de repetir un cobro o registrar una
        transferencia. Un enlace cerrado necesita al menos 30 minutos y una
        nueva verificación para liberar sus cobros.
      </p>
      {error ? <p role="alert">{error}</p> : null}
      {notice ? <p role="status">{notice}</p> : null}
      <button
        type="button"
        className="button ghost small"
        disabled={busy}
        onClick={() => setRetry((v) => v + 1)}
      >
        Actualizar intentos
      </button>
      {!rows && !error ? (
        <p>Cargando intentos…</p>
      ) : rows?.length === 0 ? (
        <p>No hay intentos por conciliar.</p>
      ) : rows ? (
        <>
          <p className="muted">
            Hasta 100 intentos recientes. Las referencias se conservan en el
            historial.
          </p>
          <ul className="content-list">
            {rows.map((row) => (
              <li key={row.id}>
                <strong>{row.title}</strong> · {money(row.amountCents)}
                <p>
                  {row.provider} ·{" "}
                  {row.paymentStatus === "completed_requires_review"
                    ? "Pago o devolución que requiere revisión"
                    : row.status === "FAILED"
                      ? "Intento sin pago confirmado"
                      : "Resultado pendiente de revisión"}
                </p>
                <small>
                  Referencia: {row.id} ·{" "}
                  {new Date(row.createdAt).toLocaleDateString("es-CL")}
                </small>
                <div className="cashMove-actions">
                  <button
                    type="button"
                    className="button secondary small"
                    disabled={busy}
                    onClick={() => void verify(row)}
                  >
                    Verificar resultado
                  </button>
                  {row.canCloseLink ? (
                    <button
                      type="button"
                      className="button ghost small"
                      disabled={busy}
                      onClick={() => void verify(row, true)}
                    >
                      Cerrar enlace de pago
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
