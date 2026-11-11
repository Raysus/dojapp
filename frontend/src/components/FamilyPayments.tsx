import { useAsyncResource } from '../hooks/useAsyncResource';
import { api } from "../api/axios";
import { useCallback, useState } from "react";
import {
  familyError,
  money,
  readFamily,
} from "../services/family-operations.service";
export default function FamilyPayments({ dojoId }: { dojoId: string }) {
  return <SchoolFamilyPayments key={dojoId} dojoId={dojoId} />;
}
function SchoolFamilyPayments({ dojoId }: { dojoId: string }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [payError, setPayError] = useState("");
  const [retry, setRetry] = useState(0);
  const load = useCallback(() => readFamily(dojoId), [dojoId]);
  const { data, error: loadError } = useAsyncResource(load, true, retry);
  const error = loadError ? familyError(loadError) : '';
  const payable =
    data?.children.flatMap((c) =>
      c.paymentResponsible
        ? c.charges.filter((q) => q.canPayOnline && selected.includes(q.id))
        : [],
    ) ?? [];
  const openPayments = [...new Map((data?.children.flatMap(c => c.charges.flatMap(q => q.openCheckout ? [q.openCheckout] : [])) ?? []).map(q => [q.id, q])).values()];
  const total = payable.reduce((n, q) => n + q.amountCents, 0);
  const responsible = data?.children.filter(child => child.paymentResponsible) ?? [];
  const responsibleBalance = responsible.reduce((sum, child) => sum + child.balance, 0);
  const canSelect = responsible.some(child => child.charges.some(charge => charge.canPayOnline));
  async function pay() {
    setBusy(true);
    setPayError("");
    try {
      const { data: result } = await api.post<{ url: string }>(
        `/payments/families/${dojoId}/checkout`,
        { entryIds: payable.map((q) => q.id) },
      );
      window.location.assign(result.url);
    } catch (e) {
      setPayError(familyError(e));
      setBusy(false);
    }
  }
  return (
    <section className="card stack">
      <h3>Pagos de la familia</h3>
      {error ? (
        <p role="alert">
          {error}{" "}
          <button
            className="button ghost"
            onClick={() => { setRetry((v) => v + 1); setSelected([]); setPayError(''); }}
          >
            Reintentar
          </button>
        </p>
      ) : !data ? (
        <p>Cargando resumen familiar…</p>
      ) : (
        <>
          {!responsible.length && <p className="alert">Pagos de solo consulta. Los pagos los gestiona otro adulto.</p>}
          <strong>Saldo pendiente de la familia · {money(data.balance)}</strong>
          {responsible.length > 0 && <p>A tu cargo · {money(responsibleBalance)}</p>}
          <ul className="content-list">
            {data.children.map((c) => (
              <li key={c.id}>
                <strong>{c.name}</strong> · {money(c.balance)} pendientes{" "}
                {c.paymentResponsible
                  ? ""
                  : "· Otro adulto gestiona estos pagos"}
                {c.paymentResponsible ? (
                  <ul className="content-list">
                    {c.charges
                      .filter((q) => q.canPayOnline)
                      .map((q) => (
                        <li key={q.id}>
                          <label>
                            <input
                              type="checkbox"
                              disabled={busy}
                              checked={selected.includes(q.id)}
                              onChange={(e) =>
                                setSelected((ids) =>
                                  e.target.checked
                                    ? [...ids, q.id]
                                    : ids.filter((id) => id !== q.id),
                                )
                              }
                            />{" "}
                            {q.title} · {money(q.amountCents)}
                          </label>
                        </li>
                      ))}
                  </ul>
                ) : null}
                <details>
                  <summary>Ver abonos y descuentos</summary>
                  {c.charges
                    .filter((q) => q.paidCents || q.discountCents)
                    .map((q) => (
                      <p key={q.id}>
                        {q.title}: abonado {money(q.paidCents)}, descuento{" "}
                        {money(q.discountCents)}, saldo{" "}
                        {money(q.status === "PENDING" ? q.amountCents : 0)}
                      </p>
                    ))}
                </details>
              </li>
            ))}
          </ul>
          {payable.length ? (
            <div className="stack">
              <strong>
                {payable.length} cobros seleccionados · {money(total)}
              </strong>
              <button
                type="button"
                className="button"
                disabled={busy || payable.length > 30}
                onClick={() => void pay()}
              >
                {busy ? "Abriendo pago…" : "Pagar selección con Mercado Pago"}
              </button>
              {payable.length > 30 ? (
                <p>Selecciona hasta 30 cobros por operación.</p>
              ) : null}
            </div>
          ) : null}
          {openPayments.map(q => <p key={q.id}><a className="button secondary" href={q.url}>Continuar un pago iniciado</a></p>)}
          {payError ? <p role="alert">{payError}</p> : null}
          {canSelect && <p className="muted">Selecciona los cobros disponibles para reunirlos en una sola operación. Los cobros automáticos se gestionan por separado.</p>}
        </>
      )}
    </section>
  );
}
