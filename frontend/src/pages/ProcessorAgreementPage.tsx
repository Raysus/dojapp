import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { useAuth } from "../auth/AuthContext";
import { APP_NAME } from "../brand";
import { LEGAL } from "../legal/constants";
import { getProcessorAgreementSections } from "../legal/processorAgreement";
import {
  acceptProcessorAgreement,
  getMyProfile,
} from "../services/users.service";
import { getNetworkErrorMessage } from "../hooks/useNetworkStatus";
import { getMyFunctions } from "../services/schoolFunctions.service";
import PublicShell from "../components/PublicShell";

export default function ProcessorAgreementPage() {
  useDocumentTitle();
  const { user } = useAuth();
  const navigate = useNavigate();
  const sections = getProcessorAgreementSections();
  const [checked, setChecked] = useState(false);
  const [acceptedAt, setAcceptedAt] = useState<string | null>(null);
  const [acceptedVersion, setAcceptedVersion] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [hasFunction, setHasFunction] = useState(false);
  const canSign =
    user?.role === "PROFESSOR" || user?.role === "ADMIN" || hasFunction;
  useEffect(() => {
    let live = true;
    if (user && !["PROFESSOR", "ADMIN"].includes(user.role))
      getMyFunctions()
        .then((result) => {
          if (live)
            setHasFunction(
              result.assignments.length > 0 ||
                (result.academicAssignments ?? 0) > 0,
            );
        })
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [user]);

  useEffect(() => {
    if (!canSign) return;
    let mounted = true;
    void getMyProfile()
      .then((me) => {
        if (!mounted) return;
        setAcceptedAt(me.processorAgreementAcceptedAt ?? null);
        setAcceptedVersion(me.processorAgreementVersion ?? null);
      })
      .catch(() => {
        /* ignore — page remains readable */
      });
    return () => {
      mounted = false;
    };
  }, [canSign]);

  const alreadyCurrent =
    !!acceptedAt && acceptedVersion === LEGAL.processorAgreementVersion;

  const onSign = async (e: FormEvent) => {
    e.preventDefault();
    if (!checked) {
      setError("Debes marcar que leíste y aceptas el acuerdo.");
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await acceptProcessorAgreement();
      setAcceptedAt(res.processorAgreementAcceptedAt);
      setAcceptedVersion(res.processorAgreementVersion);
      setSuccess("Acuerdo aceptado. Queda registrado en tu cuenta.");
      window.setTimeout(
        () =>
          navigate(user?.role === "PROFESSOR" ? "/professor" : "/funciones", {
            replace: true,
          }),
        800,
      );
    } catch (err) {
      setError(
        getNetworkErrorMessage(err) ?? "No se pudo registrar la aceptación.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <PublicShell current="terms">
      <section className="publicHero">
        <p className="kicker">Legal · Ley 21.719</p>
        <h1>Acuerdo escuela ↔ encargado</h1>
        <p>
          Roles entre tu escuela (responsable) y {APP_NAME} (encargado técnico).
          Versión {LEGAL.processorAgreementVersion}. Actualizado:{" "}
          {LEGAL.updatedAt}.
        </p>
      </section>

      <article className="card stack privacyDoc">
        {sections.map((s) => (
          <div key={s.title}>
            <h3>{s.title}</h3>
            {s.body.map((p) => (
              <p key={p.slice(0, 48)}>{p}</p>
            ))}
          </div>
        ))}

        <p className="muted">
          Encargado: {LEGAL.controllerName} ({LEGAL.controllerKind}), RUT{" "}
          {LEGAL.controllerRut}. Contacto:{" "}
          <a href={`mailto:${LEGAL.privacyEmail}`}>{LEGAL.privacyEmail}</a>.
        </p>

        {canSign ? (
          <form
            className="form stack"
            onSubmit={(e) => void onSign(e)}
            style={{ marginTop: 8 }}
          >
            <h3>Aceptación electrónica</h3>
            {alreadyCurrent ? (
              <p className="alert success" style={{ margin: 0 }}>
                Ya aceptaste la versión {acceptedVersion}
                {acceptedAt
                  ? ` el ${new Date(acceptedAt).toLocaleString("es-CL")}`
                  : ""}
                .
              </p>
            ) : (
              <>
                <label
                  className="fieldLabel"
                  style={{ display: "flex", gap: 10, alignItems: "flex-start" }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => setChecked(e.target.checked)}
                    style={{ marginTop: 3 }}
                    required
                  />
                  <span>
                    Declaro estar autorizado para ejercer mi función en la
                    escuela, haber leído este acuerdo (versión{" "}
                    {LEGAL.processorAgreementVersion}) y aceptarlo como
                    responsable del tratamiento de datos correspondiente a mi
                    función en {APP_NAME}.
                  </span>
                </label>
                {error ? <div className="alert error">{error}</div> : null}
                {success ? (
                  <div className="alert success">{success}</div>
                ) : null}
                <button
                  className="button"
                  type="submit"
                  disabled={saving || !checked}
                >
                  {saving ? "Registrando…" : "Firmar / aceptar acuerdo"}
                </button>
              </>
            )}
          </form>
        ) : (
          <p className="muted">
            Para firmar digitalmente, <Link to="/login">inicia sesión</Link> con
            una cuenta de profesor o administrador.
          </p>
        )}

        <p className="muted">
          <Link to="/privacy">Privacidad</Link>
          {" · "}
          <Link to="/terminos">Términos</Link>
          {" · "}
          <Link to="/">Volver</Link>
        </p>
      </article>
    </PublicShell>
  );
}
