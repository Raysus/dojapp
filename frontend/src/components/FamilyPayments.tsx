import { api } from "../api/axios";
import { useEffect, useState } from "react";
import {
  familyError,
  money,
  readFamily,
  type FamilySummary,
} from "../services/family-operations.service";
export default function FamilyPayments({ dojoId }: { dojoId: string }) {
  const [data, setData] = useState<FamilySummary | null>(null),
    [error, setError] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [payError, setPayError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    setData(null);
    setSelected([]);
    setPayError("");
    setError("");
    readFamily(dojoId)
      .then((v) => {
        if (live) setData(v);
      })
      .catch((e) => {
        if (live) setError(familyError(e));
      });
    return () => {
      live = false;
    };
  }, [dojoId, retry]);
  const payable =
    data?.children.flatMap((c) =>
      c.paymentResponsible
        ? c.charges.filter((q) => q.canPayOnline && selected.includes(q.id))
        : [],
    ) ?? [];
  const openPayments = [...new Map((data?.children.flatMap(c => c.charges.flatMap(q => q.openCheckout ? [q.openCheckout] : [])) ?? []).map(q => [q.id, q])).values()];
  const total = payable.reduce((n, q) => n + q.amountCents, 0);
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
            onClick={() => setRetry((v) => v + 1)}
          >
            Reintentar
          </button>
        </p>
      ) : !data ? (
        <p>Cargando resumen familiar…</p>
      ) : (
        <>
          <strong>Saldo pendiente: {money(data.balance)}</strong>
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
          <p className="muted">
            El resumen reúne a tus hijos en esta escuela. Para pagar en línea,
            selecciona los cobros de tus hijos y continúa en una sola operación.
            Los cobros automáticos activos se gestionan por separado. Si haces
            una transferencia por varios hijos, pide al profesor que distribuya
            el pago.
          </p>
        </>
      )}
    </section>
  );
}
