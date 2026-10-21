import EnrollmentAttachments from '../components/EnrollmentAttachments';
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import PublicShell from "../components/PublicShell";
import LoadingCard from "../components/ui/LoadingCard";
import {
  inspectEnrollment,
  verifyEnrollment,
} from "../services/enrollment.service";
import { apiErrorMessage } from "../utils/apiError";
export default function EnrollmentVerifyPage() {
  const [params, setParams] = useSearchParams();
  const [token] = useState(() => params.get("token") ?? "");
  const [request, setRequest] = useState<Awaited<
    ReturnType<typeof inspectEnrollment>
  > | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (params.has("token")) setParams({}, { replace: true });
  }, [params, setParams]);
  useEffect(() => {
    let alive = true;
    if (!token) {
      setError(
        "Falta el enlace de verificación. Abre el que recibiste por correo.",
      );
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
            La solicitud quedó pendiente de revisión de la escuela. Te
            avisaremos cuando la revise.
          </p>
          <Link className="button" to="/login">
            Ir a mi cuenta
          </Link>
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
      {done && request?.trial ? <section className="card stack"><h2>Tu clase de prueba</h2><p>{request.trial.name} · {request.trial.date.split('-').reverse().join('/')} · {request.trial.startTime ?? 'Consulta a la escuela'}{request.trial.endTime ? `–${request.trial.endTime}` : ''}</p>{!request.trial.available ? <p role="status">La sesión ya no está disponible. Coordina una nueva reserva con la escuela.</p> : <p>La escuela reservó un cupo para esta sesión. Contacta al profesor si necesitas cambiarlo.</p>}</section> : null}
      {done && token ? <EnrollmentAttachments token={token}/> : null}
    </PublicShell>
  );
}
