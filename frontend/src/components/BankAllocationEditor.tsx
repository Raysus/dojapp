import { useState } from "react";
import {
  confirmBankAllocations,
  type BankPreview,
  type BankRow,
  type BankAmountAllocation,
} from "../services/recordImports.service";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { apiErrorMessage } from "../utils/apiError";
import { money } from "../services/family-operations.service";
export default function BankAllocationEditor({
  dojoId,
  rows,
  preview,
  onDone,
}: {
  dojoId: string;
  rows: BankRow[];
  preview: BankPreview;
  onDone: (message: string) => void;
}) {
  const online = useNetworkStatus(),
    [items, setItems] = useState<
      Record<number, { id: string; amount: string }[]>
    >({}),
    [busy, setBusy] = useState(false),
    [confirmed, setConfirmed] = useState(false),
    [error, setError] = useState("");
  const selected: BankAmountAllocation[] = Object.entries(items).flatMap(
    ([line, values]) =>
      values
        .filter((v) => v.id)
        .map((v) => {
          const charge = preview.charges.find((c) => c.id === v.id);
          return {
            line: Number(line),
            entryId: v.id,
            amountCents: Number(v.amount),
            expectedAmountCents: charge?.amountCents ?? 0,
            expectedUpdatedAt: charge?.updatedAt ?? "",
          };
        }),
  );
  const problems: string[] = [];
  for (const [line, values] of Object.entries(items)) {
    const chosen = selected.filter((s) => s.line === Number(line));
    if (!values.length) continue;
    const row = preview.rows.find((r) => r.line === Number(line));
    if (
      values.some((v) => !v.id) ||
      chosen.some(
        (s) => !Number.isSafeInteger(s.amountCents) || s.amountCents <= 0,
      ) ||
      chosen.reduce((a, s) => a + s.amountCents, 0) !== row?.amountCents
    )
      problems.push(`Completa la distribución exacta de la fila ${line}.`);
    if (new Set(chosen.map((c) => c.entryId)).size !== chosen.length)
      problems.push(`No repitas un cobro dentro de la fila ${line}.`);
  }
  for (const charge of preview.charges)
    if (
      selected
        .filter((s) => s.entryId === charge.id)
        .reduce((a, s) => a + s.amountCents, 0) > charge.amountCents
    )
      problems.push(`La distribución supera el saldo de ${charge.title}.`);
  const change = (line: number, value: { id: string; amount: string }[]) => {
    setItems({ ...items, [line]: value });
    setConfirmed(false);
  };
  const save = async () => {
    if (
      !confirmed ||
      busy ||
      !online ||
      !preview.previewToken ||
      problems.length ||
      !selected.length
    )
      return;
    setBusy(true);
    setError("");
    try {
      const result = await confirmBankAllocations(
        dojoId,
        rows,
        preview.previewToken,
        selected,
      );
      onDone(
        result.repeated
          ? "La distribución ya estaba registrada. No se duplicaron pagos."
          : `Distribución confirmada: ${result.count} abonos y ${result.allocations} asignaciones a cobros.`,
      );
    } catch (e) {
      setError(
        apiErrorMessage(e) ??
          "No se pudo confirmar. Comprueba nuevamente la cartola y sus saldos.",
      );
      setConfirmed(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="stack" aria-label="Distribución de abonos">
      <h3>Distribuir abonos</h3>
      <p>
        Un abono puede cubrir varios cobros o hermanos. Varios abonos pueden
        completar una deuda. Distribuye el importe completo de cada fila
        seleccionada, sin superar los saldos. Las filas sin asignaciones se
        conservan sin conciliar.
      </p>
      {preview.rows
        .filter((r) => r.status === "READY")
        .map((row) => (
          <article className="recordImport-match stack" key={row.line}>
            <h4>
              Fila {row.line} · {row.reference} · {money(row.amountCents ?? 0)}
            </h4>
            {(items[row.line] ?? []).map((item, index) => (
              <div className="stack" key={index}>
                <label className="fieldLabel">
                  Cobro {index + 1} de la fila {row.line}
                  <select
                    className="input"
                    value={item.id}
                    disabled={busy || !online}
                    onChange={(e) =>
                      change(
                        row.line,
                        (items[row.line] ?? []).map((v, i) =>
                          i === index ? { ...v, id: e.target.value } : v,
                        ),
                      )
                    }
                  >
                    <option value="">Seleccionar cobro</option>
                    {preview.charges.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.studentName ? c.studentName + " · " : ""}
                        {c.title} · Saldo {money(c.amountCents)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="fieldLabel">
                  Monto para el cobro {index + 1} de la fila {row.line}
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={row.amountCents}
                    step={1}
                    value={item.amount}
                    disabled={busy || !online}
                    onChange={(e) =>
                      change(
                        row.line,
                        (items[row.line] ?? []).map((v, i) =>
                          i === index ? { ...v, amount: e.target.value } : v,
                        ),
                      )
                    }
                  />
                </label>
                <button
                  className="button ghost small"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    change(
                      row.line,
                      (items[row.line] ?? []).filter((_, i) => i !== index),
                    )
                  }
                >
                  Retirar asignación {index + 1} de la fila {row.line}
                </button>
              </div>
            ))}
            <p>
              Asignado:{" "}
              {money(
                selected
                  .filter((s) => s.line === row.line)
                  .reduce((a, s) => a + s.amountCents, 0),
              )}
            </p>
            <button
              className="button secondary"
              type="button"
              disabled={busy || !online || (items[row.line]?.length ?? 0) >= 50}
              onClick={() =>
                change(row.line, [
                  ...(items[row.line] ?? []),
                  { id: "", amount: "" },
                ])
              }
            >
              Agregar cobro a la fila {row.line}
            </button>
          </article>
        ))}
      {problems.length ? (
        <ul>
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      <label className="recordImport-confirm">
        <input
          type="checkbox"
          checked={confirmed}
          disabled={busy || !online || !selected.length || !!problems.length}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        <span>
          Revisé el origen y la distribución de cada abono seleccionado.
        </span>
      </label>
      <button
        className="button"
        type="button"
        disabled={
          busy || !online || !confirmed || !selected.length || !!problems.length
        }
        onClick={() => void save()}
      >
        {busy ? "Confirmando…" : "Confirmar distribución bancaria"}
      </button>
    </section>
  );
}
