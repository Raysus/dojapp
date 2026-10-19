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
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    setData(null);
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
          <p className="muted">
            El resumen reúne a tus hijos en esta escuela. Para pagar en línea,
            elige un hijo y su cobro. Si haces una transferencia por varios
            hijos, pide al profesor que distribuya el pago.
          </p>
        </>
      )}
    </section>
  );
}
