import { useState, type FormEvent } from "react";
import { getNetworkErrorMessage } from "../hooks/useNetworkStatus";
import { startFeeCheckout } from "../services/fees.service";
import { apiErrorMessage } from "../utils/apiError";

/** Opens one provider checkout, with the actual adult payer's contact details. */
export default function PayDueButton({
  dueId,
  label = "Pagar",
  provider = "MERCADOPAGO",
  testMode = false,
}: {
  dueId: string;
  label?: string;
  provider?: "MERCADOPAGO" | "TUU";
  testMode?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [phone, setPhone] = useState("");

  const pay = async (event?: FormEvent) => {
    event?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const contactPhone = phone.replace(/[\s()-]/g, "");
      if (provider === "TUU" && !/^\+?[0-9]{8,15}$/.test(contactPhone)) {
        setError("Ingresa un teléfono válido.");
        setBusy(false);
        return;
      }
      const { url } = await (provider === "MERCADOPAGO"
        ? startFeeCheckout(dueId)
        : startFeeCheckout(dueId, provider, contactPhone));
      window.location.assign(url);
    } catch (e) {
      setError(
        apiErrorMessage(e) ??
          getNetworkErrorMessage(e) ??
          "No pudimos abrir el proveedor de pago.",
      );
      setBusy(false);
    }
  };

  return (
    <>
      <button
        className="button small"
        type="button"
        onClick={() => (provider === "TUU" ? setDetailsOpen(true) : void pay())}
        disabled={busy}
      >
        {busy ? "Abriendo…" : label}
      </button>
      {detailsOpen && provider === "TUU" ? (
        <form className="stack" onSubmit={pay}>
          <label className="fieldLabel">
            Teléfono de quien paga
            <input
              className="input"
              type="tel"
              autoComplete="tel"
              placeholder="+56912345678"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
              maxLength={24}
            />
          </label>
          {testMode ? (
            <p role="status">
              Simulación: este intento no abona dinero ni paga la deuda.
            </p>
          ) : null}
          <div className="formActions">
            <button className="button small" disabled={busy}>
              {busy
                ? "Abriendo…"
                : testMode
                  ? "Continuar simulación"
                  : "Continuar a Tuu"}
            </button>
            <button
              className="button ghost small"
              type="button"
              disabled={busy}
              onClick={() => setDetailsOpen(false)}
            >
              Cancelar
            </button>
          </div>
        </form>
      ) : null}
      {error ? (
        <span className="muted" role="alert" style={{ fontSize: 13 }}>
          {error}
        </span>
      ) : null}
    </>
  );
}
