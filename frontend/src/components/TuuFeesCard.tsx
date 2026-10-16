import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  configureTuuAccount,
  getTuuAccount,
  type TuuAccount,
} from "../services/fees.service";
import { apiErrorMessage } from "../utils/apiError";
import { getNetworkErrorMessage } from "../hooks/useNetworkStatus";
import { api } from "../api/axios";
import { formatClp } from "../brand";

type Attempt = {
  id: string;
  status: string;
  paymentStatus: string | null;
  amountCents: number;
  testMode: boolean;
  createdAt: string;
  entry: { title: string };
  payer: { name: string | null } | null;
};

export default function TuuFeesCard({ dojoId }: { dojoId: string }) {
  const [state, setState] = useState<TuuAccount | null>(null);
  const [accountId, setAccountId] = useState("");
  const [secret, setSecret] = useState("");
  const [environment, setEnvironment] = useState<"sandbox" | "production">(
    "sandbox",
  );
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);

  useEffect(() => {
    let active = true;
    getTuuAccount(dojoId)
      .then((next) => {
        if (!active) return;
        setState(next);
        setAccountId(next.account?.accountId ?? "");
        setEnvironment(next.account?.environment ?? "sandbox");
        setEnabled(next.account?.enabled ?? false);
      })
      .catch(() => {
        if (active) setState(null);
      });
    return () => {
      active = false;
    };
  }, [dojoId]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const next = await configureTuuAccount(dojoId, {
        accountId: accountId.trim(),
        ...(secret ? { secret } : {}),
        environment,
        enabled,
      });
      setState(next);
      setSecret("");
      setNotice(
        "Configuración guardada. La clave permanece cifrada y no se muestra de nuevo.",
      );
    } catch (e) {
      setError(
        apiErrorMessage(e) ??
          getNetworkErrorMessage(e) ??
          "No se pudo guardar Tuu.",
      );
    } finally {
      setBusy(false);
    }
  };

  const loadAttempts = async () => {
    setBusy(true);
    setError(null);
    try {
      setAttempts(
        (await api.get<Attempt[]>(`/dojos/${dojoId}/payments/tuu/attempts`))
          .data,
      );
    } catch (e) {
      setError(apiErrorMessage(e) ?? "No se pudieron cargar los intentos.");
    } finally {
      setBusy(false);
    }
  };

  const closeSimulation = async (checkoutId: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.post(
        `/dojos/${dojoId}/payments/tuu/attempts/${checkoutId}/close-simulation`,
      );
      await loadAttempts();
    } catch (e) {
      setError(apiErrorMessage(e) ?? "No se pudo cerrar la simulación.");
    } finally {
      setBusy(false);
    }
  };

  if (!state) return null;
  return (
    <section className="card stack">
      <h3>Tuu Pago Online</h3>
      <p>
        Conecta la cuenta de la escuela para cobrar mensualidades, inscripciones
        y exámenes. Tuu debe habilitar Pago Online y entregar el identificador
        de cuenta y la clave secreta de cada ambiente.
      </p>
      <p className="muted">
        Configura primero el ambiente de prueba. Una simulación no paga deudas
        ni genera ingresos en Caja. Tuu aplica las condiciones de tu contrato;
        esta integración no descuenta automáticamente una comisión de Dojirapp.
      </p>
      <form className="stack" onSubmit={save} autoComplete="off">
        <label className="fieldLabel">
          Ambiente
          <select
            className="input"
            value={environment}
            onChange={(e) =>
              setEnvironment(e.target.value as "sandbox" | "production")
            }
          >
            <option value="sandbox">Prueba (sin abono en Caja)</option>
            <option value="production">Producción (cobros reales)</option>
          </select>
        </label>
        <label className="fieldLabel">
          Identificador de cuenta Tuu
          <input
            className="input"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            required
            maxLength={100}
            autoComplete="off"
          />
        </label>
        <label className="fieldLabel">
          Clave secreta {state.account ? "(dejar vacía para conservarla)" : ""}
          <input
            className="input"
            type="password"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            autoComplete="new-password"
            minLength={16}
            maxLength={512}
            required={
              !state.account ||
              state.account.accountId !== accountId.trim() ||
              state.account.environment !== environment
            }
          />
        </label>
        <label className="consentGuardian">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          {environment === "production"
            ? "Habilitar cobros reales: ya validé esta cuenta y el flujo con Tuu."
            : "Habilitar simulaciones para las familias"}
        </label>
        <p className="muted">
          Solo el profesor con{" "}
          <Link to="/account" className="link">
            verificación en dos pasos
          </Link>{" "}
          puede guardar esta configuración. Para suspender nuevos cobros,
          desmarca la casilla y guarda. Los pagos ya iniciados seguirán
          recibiendo confirmaciones.
        </p>
        {error ? <div className="alert error">{error}</div> : null}
        {notice ? (
          <div className="alert success" role="status">
            {notice}
          </div>
        ) : null}
        <button className="button secondary" disabled={busy}>
          {busy ? "Guardando…" : "Guardar Tuu"}
        </button>
      </form>
      <p className="muted">
        Los cobros automáticos siguen disponibles solo mediante Mercado Pago. La
        conexión a un POS físico Tuu corresponde a una etapa posterior.
      </p>
      <button
        className="button ghost"
        type="button"
        disabled={busy}
        onClick={() => void loadAttempts()}
      >
        Consultar últimos intentos Tuu
      </button>
      {attempts.length ? (
        <ul className="cashMoves">
          {attempts.map((attempt) => (
            <li key={attempt.id} className="cashMove">
              <div className="cashMove-main">
                <strong>{attempt.entry.title}</strong>
                <span>
                  {formatClp(attempt.amountCents)} ·{" "}
                  {attempt.payer?.name || "Pagador"} ·{" "}
                  {attempt.testMode ? "Prueba" : "Real"}
                </span>
                <span className="muted">
                  {new Date(attempt.createdAt).toLocaleString("es-CL")} ·{" "}
                  {attempt.paymentStatus || attempt.status}
                </span>
                <span className="muted">Referencia: {attempt.id}</span>
                {attempt.testMode && attempt.status === "PENDING" ? (
                  <button
                    className="button ghost small"
                    type="button"
                    disabled={busy}
                    onClick={() => void closeSimulation(attempt.id)}
                  >
                    Cerrar simulación pendiente
                  </button>
                ) : null}
                {["requires_review", "completed_requires_review"].includes(
                  attempt.paymentStatus ?? "",
                ) ? (
                  <span role="alert">
                    Revisar esta referencia con Tuu antes de repetir o conciliar
                    el cobro.
                  </span>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
