import { useSelectionReset } from '../hooks/useSelectionReset';
import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import PublicShell from "../components/PublicShell";
import ConsentChoiceList from "../components/consents/ConsentChoiceList";
import LoadingCard from "../components/ui/LoadingCard";
import {
  enrollmentForm,
  submitEnrollment,
  type AccessMode,
} from "../services/enrollment.service";
import { getMyProfile } from "../services/users.service";
import { type ConsentSelection } from "../utils/consents";
import { apiErrorMessage } from "../utils/apiError";
import { getNetworkErrorMessage } from "../hooks/useNetworkStatus";

const EMPTY = {
  studentName: "",
  studentRut: "",
  birthDate: "",
  studentEmail: "",
  accessMode: "MANAGED" as AccessMode,
  forChild: true,
  contactName: "",
  contactEmail: "",
  contactPhone: "",
  relation: "",
  emergencyName: "",
  emergencyPhone: "",
  medicalNotes: "",
  adultResponsible: false,
  acceptTerms: false,
  website: "",
};
export default function EnrollmentPage() {
  const { slug = "" } = useParams();
  const { user } = useAuth();
  const actorId = user?.sub;
  const [school, setSchool] = useState<Awaited<
    ReturnType<typeof enrollmentForm>
  > | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [selection, setSelection] = useState<ConsentSelection>({});
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  useSelectionReset([slug, actorId], () => {
    setSchool(null);
    setError(null);
    setSent(false);
    setForm(EMPTY);
    setSelection({});
  });
  useEffect(() => {
    let alive = true;

    enrollmentForm(slug)
      .then((data) => {
        if (alive) setSchool(data);
      })
      .catch((e) => {
        if (alive)
          setError(apiErrorMessage(e) ?? "No se pudo cargar el formulario.");
      });
    if (actorId)
      getMyProfile()
        .then((profile) => {
          if (alive)
            setForm((f) => ({
              ...f,
              contactName: profile.name,
              contactEmail: profile.email,
              contactPhone: profile.profile?.phone ?? "",
            }));
        })
        .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [slug, actorId]);
  const set = <K extends keyof typeof EMPTY>(
    key: K,
    value: (typeof EMPTY)[K],
  ) => setForm((f) => ({ ...f, [key]: value }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!school || !form.adultResponsible || !form.acceptTerms) return;
    setSending(true);
    setError(null);
    try {
      await submitEnrollment(slug, {
        ...form,
        studentName: form.studentName.trim(),
        studentEmail:
          form.forChild && form.accessMode === "SHARED"
            ? form.studentEmail
            : undefined,
        accessMode: form.forChild ? form.accessMode : "INDEPENDENT",
        adultResponsible: true,
        acceptTerms: true,
        consentVersion: school.consentVersion,
        decisions: school.consents.map((c) => ({
          kind: c.kind,
          granted: selection[c.kind] === true,
        })),
        medicalNotes: form.medicalNotes.trim() || undefined,
      });
      setSent(true);
      setForm(EMPTY);
      setSelection({});
    } catch (e) {
      setError(
        apiErrorMessage(e) ??
          getNetworkErrorMessage(e) ??
          "No se pudo enviar la inscripción.",
      );
    } finally {
      setSending(false);
    }
  };
  return (
    <PublicShell>
      <section className="publicHero">
        <p className="kicker">Inscripción</p>
        <h1>{school?.name ?? "Inscribirse al dojo"}</h1>
        <p>
          Para estudiantes adultos y apoderados. La escuela revisará tu
          solicitud después de confirmar tu correo.
        </p>
      </section>
      {error ? (
        <div className="alert error" role="alert">
          {error}
        </div>
      ) : null}
      {!school && !error ? (
        <LoadingCard message="Cargando inscripción…" />
      ) : null}
      {sent ? (
        <section className="card stack" role="status">
          <h2>Revisa tu correo</h2>
          <p>
            Enviamos un enlace para revisar y confirmar la solicitud. Vence en
            48 horas. Luego la escuela revisará la matrícula.
          </p>
          <p>Si no aparece, revisa la carpeta de correo no deseado.</p>
          <Link className="button secondary" to="/login">
            Ingresar a mi cuenta
          </Link>
          <button className="button secondary" onClick={() => setSent(false)}>
            Inscribir a otro alumno
          </button>
        </section>
      ) : school ? (
        <form className="form stack" onSubmit={(e) => void submit(e)}>
          <section className="card stack">
            <h2>Autorizaciones de la escuela</h2>
            <p>
              Participación y lesiones son obligatorias para ser alumno del
              dojo. Fotografía y uso de imagen es opcional: si no eliges una
              respuesta, quedará sin autorizar. Puedes cambiarla en cualquier
              momento.
            </p>
            <ConsentChoiceList
              idPrefix="inscripcion"
              current={undefined}
              selection={selection}
              onChange={(kind, granted) =>
                setSelection((s) => ({ ...s, [kind]: granted }))
              }
              expanded
              disabled={sending}
              definitions={school.consents}
            />
            {selection.PARTICIPATION === false ||
            selection.RISK_ACK === false ? (
              <p className="alert" role="status">
                Para incorporarse al dojo es necesario aceptar las dos
                autorizaciones obligatorias. Puedes consultar tus dudas con la
                escuela.
              </p>
            ) : null}
          </section>
          {school.requirements?.length ? <section className="card stack"><h2>Documentos para la inscripción</h2><p>Los adjuntarás desde el enlace que recibirás al confirmar tu correo. La escuela revisará los documentos obligatorios antes de matricular.</p><ul>{school.requirements.map(r=><li key={r.id}>{r.title} · {r.required?'Obligatorio':'Opcional'}{r.expiryRequired?' · Con fecha de vencimiento':''}</li>)}</ul></section> : null}
          <section className="card stack">
            <h2>Alumno y responsable</h2>
            <label className="fieldLabel">
              ¿A quién inscribes?
              <select
                className="input"
                value={String(form.forChild)}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    forChild: e.target.value === "true",
                    accessMode:
                      e.target.value === "true" ? "MANAGED" : "INDEPENDENT",
                  }))
                }
              >
                <option value="true">A mi hijo o alumno a cargo</option>
                <option value="false">A mí, como estudiante adulto</option>
              </select>
            </label>
            <div className="formGrid">
              <label className="fieldLabel">
                Nombre completo del alumno
                <input
                  className="input"
                  required
                  minLength={2}
                  maxLength={120}
                  value={form.studentName}
                  onChange={(e) => set("studentName", e.target.value)}
                />
              </label>
              <label className="fieldLabel">
                RUT del alumno
                <input
                  className="input"
                  required
                  maxLength={20}
                  placeholder="12.345.678-9"
                  value={form.studentRut}
                  onChange={(e) => set("studentRut", e.target.value)}
                />
              </label>
              <label className="fieldLabel">
                Fecha de nacimiento del alumno
                <input
                  className="input"
                  type="date"
                  required
                  value={form.birthDate}
                  onChange={(e) => set("birthDate", e.target.value)}
                />
              </label>
              {form.forChild ? (
                <>
                  <label className="fieldLabel">
                    Acceso del alumno
                    <select
                      className="input"
                      value={form.accessMode}
                      onChange={(e) =>
                        set("accessMode", e.target.value as AccessMode)
                      }
                    >
                      <option value="MANAGED">
                        Gestionado por el apoderado (sin correo del niño)
                      </option>
                      <option value="SHARED">
                        Compartido: alumno y apoderado con cuentas propias
                      </option>
                    </select>
                  </label>
                  {form.accessMode === "SHARED" ? (
                    <label className="fieldLabel">
                      Correo propio del alumno
                      <input
                        className="input"
                        type="email"
                        required
                        maxLength={200}
                        value={form.studentEmail}
                        onChange={(e) => set("studentEmail", e.target.value)}
                      />
                    </label>
                  ) : null}
                  <label className="fieldLabel">
                    Relación con el alumno
                    <input
                      className="input"
                      required
                      maxLength={40}
                      placeholder="Madre, padre, tutor…"
                      value={form.relation}
                      onChange={(e) => set("relation", e.target.value)}
                    />
                  </label>
                </>
              ) : null}
              <label className="fieldLabel">
                {form.forChild
                  ? "Nombre del apoderado responsable"
                  : "Tu nombre como responsable"}
                <input
                  className="input"
                  required
                  minLength={2}
                  maxLength={120}
                  autoComplete="name"
                  value={form.contactName}
                  onChange={(e) => set("contactName", e.target.value)}
                />
              </label>
              <label className="fieldLabel">
                {form.forChild ? "Correo del apoderado" : "Tu correo"}
                <input
                  className="input"
                  type="email"
                  required
                  maxLength={200}
                  autoComplete="email"
                  value={form.contactEmail}
                  onChange={(e) => set("contactEmail", e.target.value)}
                />
              </label>
              <label className="fieldLabel">
                Teléfono del responsable
                <input
                  className="input"
                  type="tel"
                  required
                  minLength={8}
                  maxLength={30}
                  autoComplete="tel"
                  value={form.contactPhone}
                  onChange={(e) => set("contactPhone", e.target.value)}
                />
              </label>
            </div>
            <p className="muted">
              Si ya tienes cuenta, usa el mismo correo. Puedes gestionar varios
              hijos. Los pagos de menores los realiza el adulto responsable.
            </p>
          </section>
          <section className="card stack">
            <h2>Contacto de emergencia</h2>
            <div className="formGrid">
              <label className="fieldLabel">
                Nombre
                <input
                  className="input"
                  required
                  minLength={2}
                  maxLength={120}
                  value={form.emergencyName}
                  onChange={(e) => set("emergencyName", e.target.value)}
                />
              </label>
              <label className="fieldLabel">
                Teléfono
                <input
                  className="input"
                  required
                  type="tel"
                  minLength={8}
                  maxLength={30}
                  value={form.emergencyPhone}
                  onChange={(e) => set("emergencyPhone", e.target.value)}
                />
              </label>
            </div>
            <label className="fieldLabel">
              Restricciones relevantes para entrenar (opcional)
              <textarea
                className="input"
                maxLength={1500}
                value={form.medicalNotes}
                onChange={(e) => set("medicalNotes", e.target.value)}
              />
            </label>
            <p className="muted">
              Comparte solo lo necesario para adaptar la práctica. Lo revisa el
              equipo autorizado de la escuela.
            </p>
          </section>
          <section className="card stack">
            <label>
              <input
                type="checkbox"
                required
                checked={form.adultResponsible}
                onChange={(e) => set("adultResponsible", e.target.checked)}
              />{" "}
              Soy mayor de edad y realizo esta solicitud como alumno adulto o
              apoderado autorizado del alumno.
            </label>
            <label>
              <input
                type="checkbox"
                required
                checked={form.acceptTerms}
                onChange={(e) => set("acceptTerms", e.target.checked)}
              />{" "}
              Acepto los{" "}
              <Link to="/terminos" target="_blank" rel="noopener">
                Términos
              </Link>{" "}
              y la{" "}
              <Link to="/privacidad" target="_blank" rel="noopener">
                Privacidad de Dojirapp
              </Link>{" "}
              para gestionar la cuenta y la solicitud.
            </label>
            <div hidden aria-hidden="true">
              <label>
                Sitio web
                <input
                  tabIndex={-1}
                  autoComplete="off"
                  value={form.website}
                  onChange={(e) => set("website", e.target.value)}
                />
              </label>
            </div>
            <button
              className="button"
              type="submit"
              disabled={
                sending ||
                selection.PARTICIPATION !== true ||
                selection.RISK_ACK !== true
              }
            >
              {sending ? "Enviando…" : "Enviar solicitud de inscripción"}
            </button>
          </section>
        </form>
      ) : null}
    </PublicShell>
  );
}
