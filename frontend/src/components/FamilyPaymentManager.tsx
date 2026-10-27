import { useSelectionReset } from '../hooks/useSelectionReset';
import { useEffect, useState } from "react";
import { api } from "../api/axios";
import { getMyDojos } from "../services/dojos.service";
import {
  familyError,
  money,
  readFamily,
  type FamilySummary,
} from "../services/family-operations.service";
export default function FamilyPaymentManager({
  dojoId,
  agreements,
  paymentsOnly = false,
}: {
  dojoId: string;
  paymentsOnly?: boolean;
  agreements: Array<{ id: string; name: string }>;
}) {
  const [allowed, setAllowed] = useState(false),
    [open, setOpen] = useState(false),
    [families, setFamilies] = useState<Array<{ id: string; name: string }>>([]),
    [guardian, setGuardian] = useState(""),
    [data, setData] = useState<FamilySummary | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({}),
    [kind, setKind] = useState<"PAYMENT" | "DISCOUNT">("PAYMENT"),
    [method, setMethod] = useState("TRANSFER"),
    [reason, setReason] = useState(""),
    [agreement, setAgreement] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [pending, setPending] = useState<{ id: string; body: string } | null>(null);
  useEffect(() => {
    let live = true;
    getMyDojos()
      .then((rows: Array<{ id: string; myRole: string }>) => {
        if (live)
          setAllowed(
            rows.some((d) => d.id === dojoId && d.myRole === "PROFESSOR"),
          );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [dojoId]);
  useEffect(() => {
    if (!open || !allowed) return;
    let live = true;
    api
      .get(`/dojos/${dojoId}/families`)
      .then((r) => {
        if (live) setFamilies(r.data);
      })
      .catch((e) => {
        if (live) setError(familyError(e));
      });
    return () => {
      live = false;
    };
  }, [open, allowed, dojoId]);
  useSelectionReset([guardian, dojoId], () => {
    setData(null);
    setAmounts({});
    setPending(null);
    setError('');
    setMessage('');
  });
  useEffect(() => {
    let live = true;

    if (guardian)
      readFamily(dojoId, guardian)
        .then((d) => {
          if (live) setData(d);
        })
        .catch((e) => {
          if (live) setError(familyError(e));
        });
    return () => {
      live = false;
    };
  }, [guardian, dojoId]);
  if (!allowed) return null;
  const charges =
    data?.children.flatMap((c) =>
      c.charges.map((q) => ({ ...q, child: c.name })),
    ) ?? [];
  const items = charges
    .filter((q) => Number(amounts[q.id]) > 0)
    .map((q) => ({
      entryId: q.id,
      amountCents: Number(amounts[q.id]),
      expectedAmountCents: q.amountCents,
    }));
  async function save() {
    if (!items.length || !reason.trim()) {
      setError("Selecciona montos y escribe el motivo o referencia.");
      return;
    }
    if (
      !window.confirm(
        `¿Registrar ${kind === "PAYMENT" ? "pago" : "descuento"} por ${money(items.reduce((s, i) => s + i.amountCents, 0))}?`,
      )
    )
      return;
    const body = JSON.stringify({
      kind,
      method: kind === "PAYMENT" ? method : undefined,
      reason,
      items,
    });
    const requestId = pending?.body === body ? pending.id : crypto.randomUUID();
    setPending({ id: requestId, body });
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api.post(`/dojos/${dojoId}/families/${guardian}/payments`, {
        ...JSON.parse(body),
        requestId,
      });
      setAmounts({});
      setPending(null);
      setMessage("Registro guardado. El saldo ya está actualizado.");
      setData(await readFamily(dojoId, guardian));
    } catch (e) {
      setError(familyError(e));
    } finally {
      setBusy(false);
    }
  }
  async function applyAgreement() {
    if (
      !window.confirm(
        "¿Aplicar este convenio a todos los hijos de este responsable? Solo afectará las mensualidades que se generen después.",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await api.post(`/dojos/${dojoId}/families/${guardian}/agreement`, {
        agreementId: agreement || null,
      });
      setMessage("Convenio familiar actualizado para cobros futuros.");
    } catch (e) {
      setError(familyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="card"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>{paymentsOnly ? "Registrar un pago recibido" : "Pagos y descuentos por familia"}</summary>
      <div className="stack">
        <p>
          Registra una transferencia o pago en efectivo para varios hijos,
          incluso si cubre solo parte del saldo.
        </p>
        <label>
          Responsable de pagos
          <select
            className="input"
            disabled={busy}
            value={guardian}
            onChange={(e) => setGuardian(e.target.value)}
          >
            <option value="">Elige un apoderado</option>
            {families.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </label>
        {error ? <p role="alert">{error}</p> : null}
        {message ? <p role="status">{message}</p> : null}
        {data ? (
          <>
            <strong>Saldo familiar: {money(data.balance)}</strong>
            <fieldset disabled={busy}>
              {!paymentsOnly ? <label>
                Tipo
                <select
                  className="input"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as typeof kind)}
                >
                  <option value="PAYMENT">Pago recibido</option>
                  <option value="DISCOUNT">
                    Descuento sobre cobros actuales
                  </option>
                </select>
              </label> : null}
              {kind === "PAYMENT" ? (
                <label>
                  Medio
                  <select
                    className="input"
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                  >
                    <option value="TRANSFER">Transferencia</option>
                    <option value="CASH">Efectivo</option>
                  </select>
                </label>
              ) : null}
              <ul className="content-list">
                {charges
                  .filter((q) => q.status === "PENDING")
                  .map((q) => (
                    <li key={q.id}>
                      <label>
                        {q.child} · {q.title} · Saldo {money(q.amountCents)}
                        <input
                          className="input"
                          aria-label={`Monto para ${q.child}, ${q.title}`}
                          type="number"
                          min="0"
                          step="1"
                          max={q.amountCents}
                          disabled={!q.canAdjust}
                          value={amounts[q.id] ?? ""}
                          placeholder="0"
                          onChange={(e) =>
                            setAmounts((a) => ({
                              ...a,
                              [q.id]: e.target.value,
                            }))
                          }
                        />
                      </label>
                      {!q.canAdjust ? (
                        <small>
                          Requiere conciliar intentos en línea o cancelar el
                          cobro automático antes de ajustar.
                        </small>
                      ) : null}
                    </li>
                  ))}
              </ul>
              <label>
                Motivo o referencia
                <input
                  className="input"
                  maxLength={200}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <p>
                Total: {money(items.reduce((s, i) => s + i.amountCents, 0))}
              </p>
              <button
                type="button"
                className="button"
                disabled={!items.length}
                onClick={() => void save()}
              >
                Registrar {kind === "PAYMENT" ? "pago" : "descuento"}
              </button>
            </fieldset>
            {!paymentsOnly ? <details>
              <summary>Convenio familiar para mensualidades futuras</summary>
              <p>
                Aplica el mismo convenio a los hijos de este responsable. Los
                cobros ya emitidos conservan su monto.
              </p>
              <select
                aria-label="Convenio familiar"
                className="input"
                disabled={busy}
                value={agreement}
                onChange={(e) => setAgreement(e.target.value)}
              >
                <option value="">Sin convenio</option>
                {agreements.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="button secondary"
                disabled={busy}
                onClick={() => void applyAgreement()}
              >
                Aplicar a la familia
              </button>
            </details> : null}
          </>
        ) : null}
      </div>
    </details>
  );
}
