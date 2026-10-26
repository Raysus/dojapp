import { useSelectionReset } from '../hooks/useSelectionReset';
import { useEffect, useRef, useState, type FormEvent } from "react";
import { isAxiosError } from "axios";
import { Link } from "react-router-dom";
import {
  closeTuuSimulation,
  configureTuuAccount,
  getTuuAccount,
  getTuuAttempts,
  type TuuAccount,
  type TuuAttempt,
} from "../services/fees.service";
import { apiErrorMessage } from "../utils/apiError";
import { getNetworkErrorMessage } from "../hooks/useNetworkStatus";
import { formatClp } from "../brand";
import "../styles/payment-setup.css";

const STEPS = ["Solicitar habilitación", "Ingresar datos", "Revisar y activar"];
const TUU_HELP =
  "https://help.tuu.cl/temas-de-ayuda/5pKp9Zk7c41cBeKgJEzQRB/integraci%C3%B3n-jumpseller-con-tuu-pago-online/ebqR9ReW2J5s3DHYKZxvmr";

function attemptStatus(attempt: TuuAttempt) {
  if (attempt.paymentStatus === "requires_review")
    return "Necesita revisión con Tuu";
  if (attempt.paymentStatus === "completed_requires_review")
    return "Pago recibido: necesita conciliación";
  if (attempt.paymentStatus === "simulation_closed")
    return "Simulación cerrada";
  if (attempt.status === "PAID")
    return attempt.testMode ? "Simulación completada" : "Pago confirmado";
  if (attempt.status === "FAILED") return "Pago no completado";
  return "Esperando confirmación de Tuu";
}

const TUU_PAUSED = true;
export default function TuuFeesCard({ dojoId }: { dojoId: string }) {
  if (TUU_PAUSED) return <section className="card stack"><h3>Tuu no está disponible por ahora</h3><p>Los nuevos cobros con Tuu están deshabilitados mientras completamos su validación. Puedes usar Mercado Pago o registrar transferencias y efectivo.</p><p className="muted">Las confirmaciones de intentos anteriores se siguen recibiendo.</p></section>;
  return <TuuConfiguration dojoId={dojoId} />;
}
function TuuConfiguration({ dojoId }: { dojoId: string }) {
  const [state, setState] = useState<TuuAccount | null>(null);
  const [hidden, setHidden] = useState(false);
  const [reload, setReload] = useState(0);
  const [step, setStep] = useState(0);
  const [accountId, setAccountId] = useState("");
  const [secret, setSecret] = useState("");
  const [environment, setEnvironment] = useState<"sandbox" | "production">(
    "sandbox",
  );
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<TuuAttempt[]>([]);
  const [attemptsLoaded, setAttemptsLoaded] = useState(false);
  const generation = useRef(0);
  const stepHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (step > 0) stepHeading.current?.focus();
  }, [step]);

  useSelectionReset([dojoId, reload], () => {
    setState(null);
    setHidden(false);
    setLoadError(null);
    setError(null);
    setSecret('');
    setAcknowledged(false);
    setAttempts([]);
    setAttemptsLoaded(false);
    setNotice(null);
    setBusy(false);
    setStep(0);
  });
  useEffect(() => {
    const current = ++generation.current;

    getTuuAccount(dojoId)
      .then((next) => {
        if (generation.current !== current) return;
        setState(next);
        setAccountId(next.account?.accountId ?? "");
        setEnvironment(next.account?.environment ?? "sandbox");
      })
      .catch((e) => {
        if (generation.current !== current) return;
        if (isAxiosError(e) && e.response?.status === 403) setHidden(true);
        else
          setLoadError(
            getNetworkErrorMessage(e) ??
              "No se pudo cargar la configuración de Tuu.",
          );
      });
    return () => {
      generation.current = generation.current + 1;
    };
  }, [dojoId, reload]);

  const resetForm = () => {
    setAccountId(state?.account?.accountId ?? "");
    setEnvironment(state?.account?.environment ?? "sandbox");
    setSecret("");
    setAcknowledged(false);
    setError(null);
    setStep(0);
  };

  const save = async (enabled: boolean) => {
    const current = generation.current;
    if (enabled && !acknowledged) return;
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
      if (generation.current !== current) return;
      setState(next);
      setSecret("");
      setAcknowledged(false);
      setStep(0);
      setNotice(
        !enabled
          ? "Datos guardados. Tuu queda deshabilitado para nuevos pagos."
          : environment === "sandbox"
            ? "Simulaciones habilitadas. Las pruebas no abonan dinero ni pagan deudas."
            : "Cobros Tuu habilitados. Los pagos se confirmarán cuando Tuu notifique su resultado.",
      );
    } catch (e) {
      if (generation.current === current)
        setError(
          apiErrorMessage(e) ??
            getNetworkErrorMessage(e) ??
            "No se pudo guardar Tuu.",
        );
    } finally {
      if (generation.current === current) setBusy(false);
    }
  };

  const pause = async () => {
    if (!state?.account) return;
    const current = generation.current;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const next = await configureTuuAccount(dojoId, {
        accountId: state.account.accountId,
        environment: state.account.environment,
        enabled: false,
      });
      if (generation.current !== current) return;
      setState(next);
      setNotice(
        "Nuevos pagos Tuu deshabilitados. Los intentos anteriores seguirán recibiendo confirmaciones.",
      );
    } catch (e) {
      if (generation.current === current)
        setError(
          apiErrorMessage(e) ??
            getNetworkErrorMessage(e) ??
            "No se pudo deshabilitar Tuu.",
        );
    } finally {
      if (generation.current === current) setBusy(false);
    }
  };

  const loadAttempts = async () => {
    const current = generation.current;
    setBusy(true);
    setError(null);
    try {
      const next = await getTuuAttempts(dojoId);
      if (generation.current === current) {
        setAttempts(next);
        setAttemptsLoaded(true);
      }
    } catch (e) {
      if (generation.current === current)
        setError(
          apiErrorMessage(e) ??
            getNetworkErrorMessage(e) ??
            "No se pudieron cargar los intentos.",
        );
    } finally {
      if (generation.current === current) setBusy(false);
    }
  };

  const closeSimulation = async (checkoutId: string) => {
    const current = generation.current;
    setBusy(true);
    setError(null);
    try {
      await closeTuuSimulation(dojoId, checkoutId);
      if (generation.current !== current) return;
      const next = await getTuuAttempts(dojoId);
      if (generation.current === current) {
        setAttempts(next);
        setAttemptsLoaded(true);
      }
    } catch (e) {
      if (generation.current === current)
        setError(apiErrorMessage(e) ?? "No se pudo cerrar la simulación.");
    } finally {
      if (generation.current === current) setBusy(false);
    }
  };

  const review = (event: FormEvent) => {
    event.preventDefault();
    setAcknowledged(false);
    setStep(3);
    setError(null);
  };
  if (hidden) return null;
  if (loadError)
    return (
      <section className="card stack">
        <h3>Tuu Pago Online</h3>
        <p role="alert">{loadError}</p>
        <button
          className="button secondary"
          onClick={() => setReload((value) => value + 1)}
        >
          Volver a cargar Tuu
        </button>
      </section>
    );
  if (!state)
    return (
      <section className="card" aria-busy="true">
        <p>Cargando configuración de Tuu…</p>
      </section>
    );

  const account = state.account;
  const needsSecret =
    !account ||
    account.accountId !== accountId.trim() ||
    account.environment !== environment;
  return (
    <section className="card stack" aria-label="Configuración Tuu Pago Online">
      <div>
        <h3>Tuu Pago Online</h3>
        <p>
          Conecta la cuenta de tu escuela mediante este asistente. El dinero
          llega a la cuenta Tuu que configures.
        </p>
      </div>
      {error ? (
        <div className="alert error" role="alert">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="alert success" role="status">
          {notice}
        </div>
      ) : null}
      {step === 0 ? (
        <>
          <p className="paymentSetupStatus">
            {account?.enabled
              ? account.environment === "sandbox"
                ? "Simulaciones habilitadas · sin abono en Caja"
                : "Cobros reales habilitados"
              : account
                ? "Datos guardados · nuevos pagos deshabilitados"
                : "Tuu aún no está configurado"}
          </p>
          {account ? (
            <p className="muted">
              Cuenta {account.accountId} ·{" "}
              {account.environment === "sandbox" ? "Prueba" : "Cobros reales"}
            </p>
          ) : null}
          <p>
            Necesitarás que Tuu habilite Pago Online y te entregue el código de
            comercio y la clave de integración.
          </p>
          <div className="formActions">
            <button
              className="button secondary"
              disabled={busy}
              onClick={() => {
                resetForm();
                setNotice(null);
                setStep(account ? 2 : 1);
              }}
            >
              {account
                ? "Configurar o activar Tuu"
                : "Configurar Tuu paso a paso"}
            </button>
            {account?.enabled ? (
              <button
                className="button ghost"
                disabled={busy}
                onClick={() => void pause()}
              >
                Deshabilitar nuevos pagos Tuu
              </button>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <ol
            className="paymentSetupSteps"
            aria-label="Pasos para conectar Tuu"
          >
            {STEPS.map((label, index) => (
              <li
                key={label}
                aria-current={step === index + 1 ? "step" : undefined}
              >
                <span aria-hidden="true">{index + 1}</span>
                {label}
              </li>
            ))}
          </ol>
          {step === 1 ? (
            <div className="stack">
              <h4 ref={stepHeading} tabIndex={-1}>
                1. Solicita Tuu Pago Online
              </h4>
              <p>
                Solicita a Tuu habilitar Pago Online para integraciones a nombre
                de la escuela o del titular que recibirá los pagos. Si ya
                utilizas un POS Tuu, solicita también este servicio.
              </p>
              <p>
                Pide el <strong>código de comercio (account_id)</strong> y la{" "}
                <strong>clave secreta</strong> para los ambientes de prueba y
                cobros reales. Tuu debe entregarte estos datos.
              </p>
              <div className="formActions">
                <a
                  className="button secondary"
                  href="https://www.tuu.cl/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Solicitar Pago Online en Tuu
                </a>
                <a
                  className="link"
                  href={TUU_HELP}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Ver instrucciones oficiales de Tuu
                </a>
              </div>
              <p className="muted">
                Antes de guardar los datos, activa la{" "}
                <Link className="link" to="/account">
                  verificación en dos pasos
                </Link>{" "}
                de tu cuenta Dojirapp.
              </p>
              <div className="formActions">
                <button
                  className="button"
                  disabled={busy}
                  onClick={() => setStep(2)}
                >
                  Ya tengo mis datos de Tuu
                </button>
                <button className="button ghost" onClick={resetForm}>
                  Cerrar asistente
                </button>
              </div>
            </div>
          ) : null}
          {step === 2 ? (
            <form className="stack" onSubmit={review} autoComplete="off">
              <h4 ref={stepHeading} tabIndex={-1}>
                2. Ingresa los datos entregados por Tuu
              </h4>
              <label className="fieldLabel">
                ¿Qué quieres configurar?
                <select
                  className="input"
                  value={environment}
                  onChange={(e) => {
                    setEnvironment(e.target.value as "sandbox" | "production");
                    setSecret("");
                    setAcknowledged(false);
                  }}
                >
                  <option value="sandbox">
                    Pruebas: simular pagos sin abonar dinero
                  </option>
                  <option value="production">
                    Cobros reales de la escuela
                  </option>
                </select>
              </label>
              <label className="fieldLabel">
                Código de comercio Tuu (account_id)
                <input
                  className="input"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  required
                  pattern="(?:[a-zA-Z0-9_]|-){1,100}"
                  maxLength={100}
                  autoComplete="off"
                  spellCheck={false}
                />
                <span className="muted">
                  Copia el código de la cuenta que recibirá los pagos.
                </span>
              </label>
              <label className="fieldLabel">
                Clave secreta entregada por Tuu
                <input
                  className="input"
                  type="password"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  autoComplete="new-password"
                  minLength={16}
                  maxLength={512}
                  required={needsSecret}
                />
                <span className="muted">
                  {needsSecret
                    ? "Utiliza la clave de Pago Online correspondiente al ambiente elegido."
                    : "Deja el campo vacío para conservar la clave guardada."}{" "}
                  La clave se guardará cifrada.
                </span>
              </label>
              <div className="formActions">
                <button className="button" type="submit">
                  Revisar configuración
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => {
                    setSecret("");
                    setStep(1);
                  }}
                >
                  Volver a las instrucciones
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={resetForm}
                >
                  Cancelar
                </button>
              </div>
            </form>
          ) : null}
          {step === 3 ? (
            <div className="stack">
              <h4 ref={stepHeading} tabIndex={-1}>
                3. Revisa y elige cuándo activar
              </h4>
              <dl className="paymentSetupReview">
                <dt>Cuenta Tuu</dt>
                <dd>{accountId.trim()}</dd>
                <dt>Modalidad</dt>
                <dd>
                  {environment === "sandbox"
                    ? "Simulaciones · sin abono en Caja"
                    : "Cobros reales"}
                </dd>
                <dt>Clave</dt>
                <dd>
                  {secret
                    ? "Se guardará una nueva clave cifrada"
                    : "Se conservará la clave guardada"}
                </dd>
              </dl>
              <p>
                Guardar los datos no comprueba la conexión con Tuu. Un pago
                queda confirmado cuando Tuu comunica su resultado a Dojirapp.
              </p>
              {environment === "sandbox" ? (
                <p>
                  Al habilitar pruebas, las familias verán «Simular con Tuu» en
                  sus cobros pendientes. Las simulaciones no pagan deudas ni
                  generan ingresos en Caja. Después podrás consultar sus
                  resultados más abajo.
                </p>
              ) : (
                <p>
                  Antes de habilitar cobros reales, completa las pruebas
                  indicadas por Tuu y comprueba su confirmación en el listado de
                  intentos. Para pagos reales, usa las credenciales de la cuenta
                  habilitada por Tuu.
                </p>
              )}
              <label className="consentGuardian">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  disabled={busy}
                  onChange={(e) => setAcknowledged(e.target.checked)}
                />
                <span>
                  {environment === "sandbox"
                    ? "Entiendo que habilitaré simulaciones visibles para las familias, sin abonar dinero."
                    : "Confirmo que completé las pruebas con Tuu y que esta cuenta tiene Pago Online habilitado para cobros reales."}
                </span>
              </label>
              <p className="muted">
                Para guardar o activar se requiere la{" "}
                <Link className="link" to="/account">
                  verificación en dos pasos
                </Link>
                . Tuu aplica las condiciones de tu contrato; esta integración no
                descuenta automáticamente una comisión de Dojirapp.
              </p>
              <div className="formActions">
                <button
                  className="button"
                  disabled={busy || !acknowledged}
                  onClick={() => void save(true)}
                >
                  {busy
                    ? "Procesando…"
                    : environment === "sandbox"
                      ? "Habilitar simulaciones Tuu"
                      : "Activar cobros Tuu"}
                </button>
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() => void save(false)}
                >
                  Guardar sin activar
                </button>
                <button
                  className="button ghost"
                  disabled={busy}
                  onClick={() => {
                    setAcknowledged(false);
                    setStep(2);
                  }}
                >
                  Corregir datos
                </button>
                <button
                  className="button ghost"
                  disabled={busy}
                  onClick={resetForm}
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : null}
        </>
      )}
      <details className="stack">
        <summary>Consultar pagos y simulaciones Tuu</summary>
        <div className="stack">
          <p className="muted">
            Aquí puedes revisar las confirmaciones y compartir una referencia
            con Tuu cuando un intento necesite revisión.
          </p>
          <button
            className="button ghost"
            disabled={busy}
            onClick={() => void loadAttempts()}
          >
            {busy ? "Procesando…" : "Consultar últimos intentos Tuu"}
          </button>
          {attemptsLoaded && !attempts.length ? (
            <p role="status">Todavía no hay intentos Tuu en esta escuela.</p>
          ) : null}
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
                      {attemptStatus(attempt)}
                    </span>
                    <span className="muted">Referencia: {attempt.id}</span>
                    {attempt.testMode && attempt.status === "PENDING" ? (
                      <button
                        className="button ghost small"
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
                        Revisa esta referencia con Tuu antes de repetir o
                        conciliar el cobro.
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </details>
      <p className="muted">
        Los cobros automáticos siguen disponibles mediante Mercado Pago. La
        conexión a un POS físico Tuu corresponde a una etapa posterior.
      </p>
    </section>
  );
}
