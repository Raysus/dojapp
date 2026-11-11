import {FamilyTrialBooking} from '../components/ManagementExtensions';
import EnrollmentAttachments from '../components/EnrollmentAttachments';
import { useEffect, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import PublicShell from "../components/PublicShell";
import LoadingCard from "../components/ui/LoadingCard";
import {
  inspectEnrollment,
  verifyEnrollment,
} from "../services/enrollment.service";
import { apiErrorMessage } from "../utils/apiError";
export default function EnrollmentVerifyPage() {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const fromLink = params.get("token");
  const candidate = fromLink ?? (state as { enrollmentToken?: unknown } | null)?.enrollmentToken;
  const token = typeof candidate === "string" && /^[A-Za-z0-9_-]{43}$/.test(candidate) ? candidate : "";

  useEffect(() => {
    if (fromLink === null) return;
    const nextParams = new URLSearchParams(params);
    nextParams.delete("token");
    // Keep the token with this history entry so refresh works without exposing it in the URL.
    setParams(nextParams, { replace: true, state: token ? { enrollmentToken: token } : null });
  }, [fromLink, params, setParams, token]);

  return <EnrollmentVerification key={token} token={token} />;
}

function EnrollmentVerification({ token }: { token: string }) {
  const [request, setRequest] = useState<Awaited<
    ReturnType<typeof inspectEnrollment>
  > | null>(null);
  const [error, setError] = useState<string | null>(token ? null : "Falta el enlace de verificación. Abre el que recibiste por correo.");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    let alive = true;
    if (!token) {
      return;
    }
    inspectEnrollment(token)
      .then((data) => {
        if (alive) {
          setRequest(data);
          setDone(data.alreadyVerified);
        }
      })
      .catch((e) => {
        if (alive)
          setError(apiErrorMessage(e) ?? "No se pudo revisar la solicitud.");
      });
    return () => {
      alive = false;
    };
  }, [token]);
  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await verifyEnrollment(token);
      setDone(true);
    } catch (e) {
      setError(apiErrorMessage(e) ?? "No se pudo confirmar la solicitud.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <PublicShell>
      <section className="publicHero">
        <h1>Confirmar inscripción</h1>
      </section>
      {error ? (
        <p className="alert error" role="alert">
          {error}
        </p>
      ) : null}
      {!request && !error ? (
        <LoadingCard message="Revisando la solicitud…" />
      ) : null}
      {done ? (
        <section className="card stack" role="status">
          <h2>Correo confirmado</h2>
          <p>
            La escuela revisará tu solicitud y te avisará por correo. Si aprueba
            la matrícula y aún no tienes cuenta, recibirás una invitación para
            activarla.
          </p>
        </section>
      ) : request ? (
        <section className="card stack">
          <h2>
            {request.studentName} · {request.schoolName}
          </h2>
          <p>
            Responsable: {request.contactName}. Confirma solo si realizaste esta
            solicitud y estás de acuerdo con las respuestas.
          </p>
          {request.decisions.map((d) => (
            <div key={d.kind}>
              <p>
                <strong>{d.granted ? "Acepta" : "No acepta"}</strong> · Versión{" "}
                {d.version}
              </p>
              <p style={{ whiteSpace: "pre-wrap" }}>{d.textSnapshot}</p>
            </div>
          ))}
          <button
            className="button"
            disabled={busy}
            onClick={() => void confirm()}
          >
            {busy ? "Confirmando…" : "Confirmar correo y solicitud"}
          </button>
        </section>
      ) : null}
      {done && token ? <FamilyTrialBooking token={token}/> : null}
      {done && token ? <EnrollmentAttachments token={token}/> : null}
    </PublicShell>
  );
}
