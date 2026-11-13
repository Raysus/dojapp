import { useSelectionReset } from '../hooks/useSelectionReset';
import { ENROLLMENT_STAGES } from '../platform/enrollmentStage';
import {EnrollmentConfiguration} from '../components/ManagementExtensions';
import EnrollmentAttachments from '../components/EnrollmentAttachments';
import TrialBooking from '../components/TrialBooking';
import EnrollmentStage from '../components/EnrollmentStage';
import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import TrialAttendanceControl from "../components/TrialAttendanceControl";
import { api } from "../api/axios";
import { getDojoGrades } from "../services/dojos.service";
import {
  getEnrollmentSettings,
  listEnrollments,
  reviewEnrollment,
  setEnrollmentOpen,
  type EnrollmentRow,
} from "../services/enrollment.service";
import PageHeader from "../components/ui/PageHeader";
import LoadingCard from "../components/ui/LoadingCard";
import { apiErrorMessage } from "../utils/apiError";
const LABEL = {
  PENDING_EMAIL: "Falta confirmar correo",
  PENDING_REVIEW: "Pendiente de revisión",
  APPROVED: "Matriculada",
  REJECTED: "Rechazada",
};
export default function DojoEnrollments() {
  const { dojoId = "" } = useParams();
  const [params] = useSearchParams();
  const focusedId = params.get('solicitud') ?? undefined;
  const [settings, setSettings] = useState<Awaited<
    ReturnType<typeof getEnrollmentSettings>
  > | null>(null);
  const [rows, setRows] = useState<EnrollmentRow[]>([]);
  const [stageFilter, setStageFilter] = useState("");
  const [search, setSearch] = useState("");
  const [grades, setGrades] = useState<Array<{ id: string; name: string }>>([]);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [qr, setQr] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {

    try {
      const [s, r, g] = await Promise.all([
        getEnrollmentSettings(dojoId),
        listEnrollments(dojoId, focusedId),
        getDojoGrades(dojoId),
      ]);
      setSettings(s);
      setRows(r);
      setGrades(g);
    } catch (e) {
      setError(
        apiErrorMessage(e) ?? "No se pudieron cargar las inscripciones.",
      );
    }
  }, [dojoId, focusedId]);
  useSelectionReset([load], () => {
    setError(null);
  });
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);
  useEffect(() => {
    let url: string | undefined;
    let alive = true;
    if (settings?.url)
      api
        .get(`/dojos/${dojoId}/enrollments/qr`, { responseType: "blob" })
        .then((res) => {
          if (alive) {
            url = URL.createObjectURL(res.data);
            setQr(url);
          }
        })
        .catch(() => undefined);
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
      setQr("");
    };
  }, [dojoId, settings?.url]);
  const toggle = async () => {
    if (!settings) return;
    setBusy(true);
    setError(null);
    try {
      { const loadedValue = await setEnrollmentOpen(dojoId, !settings.open); setSettings(loadedValue); }
    } catch (e) {
      setError(apiErrorMessage(e) ?? "No se pudo cambiar la apertura.");
    } finally {
      setBusy(false);
    }
  };
  const review = async (
    row: EnrollmentRow,
    status: "APPROVED" | "REJECTED",
  ) => {
    if (
      status === "REJECTED" &&
      !window.confirm(`¿Rechazar la solicitud de ${row.studentName}?`)
    )
      return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await reviewEnrollment(dojoId, row.id, {
        status,
        gradeId: choices[row.id] || undefined,
        note: notes[row.id]?.trim() || undefined,
      });
      setNotice(
        status === "APPROVED"
          ? result.invitation === "failed"
            ? "Matrícula creada, pero no se pudo enviar la invitación. Reenvíala desde la ficha del alumno o del apoderado."
            : "Matrícula aprobada. Se notificó al responsable."
          : "Solicitud rechazada. Se notificó al responsable.",
      );
      await load();
    } catch (e) {
      setError(apiErrorMessage(e) ?? "No se pudo revisar la solicitud.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="screen">
      <PageHeader
        title="Inscripciones"
        subtitle="Revisa las solicitudes y activa matrículas con autorizaciones vigentes."
        action={
          <div className="actionBar">
            <Link className="button secondary" to={`/dojos/${dojoId}/inscripciones/conversion`}>
              Conversión de inscripciones
            </Link>
            <Link className="button secondary" to={`/dojos/${dojoId}/inscripciones/renovacion`}>
              Renovación de matrícula
            </Link>
            <Link className="button secondary" to={`/professor/dojos/${dojoId}/alumnos`}>Alumnos</Link>
          </div>
        }
      />
      {error ? (
        <p className="alert error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="alert success" role="status">
          {notice}
        </p>
      ) : null}
      {!settings && !error ? (
        <LoadingCard message="Cargando inscripciones…" />
      ) : null}
      <section className="stack">
        <h2>Solicitudes</h2>
        {focusedId && <Link to={`/dojos/${dojoId}/inscripciones`}>Ver todas las solicitudes</Link>}
        <p className="muted">Hasta 200 solicitudes más recientes. El correo y las autorizaciones siguen siendo obligatorios antes de matricular.</p>
        <label className="fieldLabel">Buscar estudiante o responsable<input className="input" value={search} onChange={e => setSearch(e.target.value)} /></label>
        <label className="fieldLabel">Filtrar por etapa<select className="input" value={stageFilter} onChange={e => setStageFilter(e.target.value)}><option value="">Todas las solicitudes cargadas</option><option value="PENDING_EMAIL">Falta confirmar correo</option>{Object.entries(ENROLLMENT_STAGES).map(([value, label]) => <option key={value} value={value}>{label} ({rows.filter(r => r.status === 'PENDING_REVIEW' && (r.reviewStage ?? 'NEW') === value).length})</option>)}<option value="APPROVED">Matriculadas</option><option value="REJECTED">Rechazadas</option></select></label>
        {!rows.length && settings ? <p>No hay solicitudes todavía.</p> : null}
        {rows.filter(row => (!stageFilter || (row.status === 'PENDING_REVIEW' ? (row.reviewStage ?? 'NEW') : row.status) === stageFilter) && `${row.studentName} ${row.contactName}`.toLocaleLowerCase('es').includes(search.trim().toLocaleLowerCase('es'))).map((row) => (
          <article className="card stack" key={row.id}>
            <div>
              <h3>{row.studentName}</h3>
              <span className="pill">{row.status === 'PENDING_REVIEW' ? ENROLLMENT_STAGES[row.reviewStage ?? 'NEW'] : LABEL[row.status]}</span>
              <p className="muted">
                {new Date(row.createdAt).toLocaleString("es-CL")}
              </p>
            </div>
            <p>
              RUT: {row.studentRut} · Nacimiento:{" "}
              {String(row.birthDate).slice(0, 10)}
            </p>
            <p>
              Responsable: {row.contactName} · {row.contactEmail} ·{" "}
              {row.contactPhone}
              {row.relation ? ` · ${row.relation}` : ""}
            </p>
            <p>
              Acceso:{" "}
              {row.accessMode === "MANAGED"
                ? "Gestionado por apoderado"
                : row.accessMode === "SHARED"
                  ? "Compartido"
                  : "Propio del alumno adulto"}
            </p>
            <p>
              Emergencia: {row.emergencyName} · {row.emergencyPhone}
            </p>
            {row.medicalNotes ? (
              <details>
                <summary>Restricciones para entrenar</summary>
                <p>{row.medicalNotes}</p>
              </details>
            ) : null}
            <p>
              Participación: aceptada · Lesiones: aceptada · Imagen:{" "}
              {row.decisions.find((d) => d.kind === "IMAGE_USE")?.granted
                ? "Autorizada"
                : "No autorizada"}
            </p>
            {row.trialDate && <p>Prueba coordinada: {new Date(row.trialDate).toLocaleDateString('es-CL', { timeZone: 'UTC' })}.</p>}
            {row.verifiedAt && <TrialAttendanceControl dojoId={dojoId} id={row.id}
              day={(row.trialAttendanceOn ?? row.trialDate)?.slice(0, 10) ?? null}
              status={row.trialAttendance ?? null} onSaved={() => void load()} />}
            {row.status === "PENDING_REVIEW" ? (
              <>
                <EnrollmentStage dojoId={dojoId} row={row} onUpdated={load} />
                <label className="fieldLabel">
                  Grado de ingreso
                  <select
                    className="input"
                    value={choices[row.id] ?? ""}
                    onChange={(e) =>
                      setChoices((c) => ({ ...c, [row.id]: e.target.value }))
                    }
                  >
                    <option value="">Seleccionar grado</option>
                    {grades.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="fieldLabel">
                  Nota de revisión (opcional)
                  <textarea
                    className="input"
                    maxLength={500}
                    value={notes[row.id] ?? ""}
                    onChange={(e) =>
                      setNotes((n) => ({ ...n, [row.id]: e.target.value }))
                    }
                  />
                </label>
                {row.reviewStage !== 'READY' && <p className="muted">Guarda primero la etapa «Lista para matricular» cuando hayas revisado los pendientes.</p>}
                <div className="actionBar">
                  <button
                    className="button"
                    disabled={busy || !choices[row.id] || row.reviewStage !== "READY"}
                    onClick={() => void review(row, "APPROVED")}
                  >
                    Aprobar matrícula
                  </button>
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={() => void review(row, "REJECTED")}
                  >
                    Rechazar solicitud
                  </button>
                </div>
              </>
            ) : null}
            {row.verifiedAt ? <EnrollmentAttachments dojoId={dojoId} enrollmentId={row.id} editable={row.status === "PENDING_REVIEW"} onUpdated={load}/> : null}
            <TrialBooking dojoId={dojoId} row={row} onUpdated={load}/>
            {row.status === "PENDING_EMAIL" ? (
              <p>
                El responsable debe confirmar el enlace recibido por correo
                antes de aprobar.
              </p>
            ) : null}
            {row.status === "APPROVED" && row.studentId ? (
              <Link to={`/dojos/${dojoId}/students/${row.studentId}`}>
                Abrir ficha del alumno
              </Link>
            ) : null}
            {row.reviewNote ? <p>Revisión: {row.reviewNote}</p> : null}
          </article>
        ))}
      </section>
      {settings && <details className="card stack"><summary>Configurar y compartir el formulario de inscripción</summary>
      {settings ? <EnrollmentConfiguration dojoId={dojoId}/> : null}
      {settings ? (
        <section className="card stack">
          <h2>Formulario de la escuela</h2>
          <p>
            {settings.open
              ? "Abierto: las familias pueden enviar solicitudes."
              : "Cerrado: el formulario no recibe solicitudes nuevas."}
          </p>
          <button
            className="button secondary"
            disabled={busy}
            onClick={() => void toggle()}
          >
            {settings.open ? "Cerrar inscripciones" : "Abrir inscripciones"}
          </button>
          {settings.url ? (
            <>
              <label className="fieldLabel">
                Enlace para compartir
                <input
                  className="input"
                  readOnly
                  value={settings.url}
                  onFocus={(e) => e.currentTarget.select()}
                />
              </label>
              <div className="actionBar">
                <button
                  className="button secondary"
                  onClick={() => {
                    void navigator.clipboard
                      .writeText(settings.url!)
                      .then(() => setNotice("Enlace copiado."))
                      .catch(() =>
                        setNotice("Selecciona el enlace y cópialo."),
                      );
                  }}
                >
                  Copiar enlace
                </button>
                {settings.open ? (
                  <a
                    className="button secondary"
                    href={settings.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Ver formulario
                  </a>
                ) : null}
                {qr ? (
                  <a
                    className="button secondary"
                    href={qr}
                    download="inscripcion-dojo.svg"
                  >
                    Descargar QR
                  </a>
                ) : null}
              </div>
              {qr ? (
                <img
                  src={qr}
                  alt="QR de inscripción de la escuela"
                  width={180}
                  height={180}
                />
              ) : null}
            </>
          ) : null}
        </section>
      ) : null}
      </details>}
    </div>
  );
}
