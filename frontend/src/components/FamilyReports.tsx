import { useSelectionReset } from '../hooks/useSelectionReset';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { useCallback, useEffect, useState } from "react";
import { api } from "../api/axios";
import { getMyDojos } from "../services/dojos.service";
import {
  familyError,
  reportPath,
  type FamilyReport,
  type ReportDraft,
  type ReportStats,
} from "../services/family-operations.service";
function Stats({ stats }: { stats: ReportStats }) {
  return (
    <div>
      <p>
        Asistencia: {stats.present} de {stats.recorded} clases registradas ·
        Llegadas tarde: {stats.late}
      </p>
      <p className="muted">
        Las clases sin registro no se cuentan como faltas.
      </p>
      {stats.promotions.length ? (
        <ul>
          {stats.promotions.map((p, i) => (
            <li key={i}>
              {p.date}: avance a {p.grade}
            </li>
          ))}
        </ul>
      ) : (
        <p>Sin cambios de grado registrados en este mes.</p>
      )}
    </div>
  );
}
export function FamilyReportEditor({
  dojoId,
  studentId,
}: {
  dojoId: string;
  studentId: string;
}) {
  const [open, setOpen] = useState(false),
    [canEdit, setCanEdit] = useState(false),
    [period, setPeriod] = useState(
      new Date()
        .toLocaleDateString("sv-SE", { timeZone: "America/Santiago" })
        .slice(0, 7),
    ),
    [data, setData] = useState<ReportDraft | null>(null),
    [summary, setSummary] = useState(""),
    [goals, setGoals] = useState(""),
    [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    getMyDojos()
      .then((rows: Array<{ id: string; myRole: string }>) => {
        if (live)
          setCanEdit(
            rows.some((d) => d.id === dojoId && d.myRole === "PROFESSOR"),
          );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [dojoId]);
  useSelectionReset([open, dojoId, studentId, period, reload], () => {
    setData(null);
    setError('');
    setMessage('');
  });
  useEffect(() => {
    let live = true;
    if (!open) return;

    api
      .get<ReportDraft>(reportPath(dojoId, studentId), { params: { period } })
      .then((r) => {
        if (live) {
          setData(r.data);
          setSummary(r.data.report?.summary ?? "");
          setGoals(r.data.report?.goals ?? "");
          setDirty(false);
        }
      })
      .catch((e) => {
        if (live) setError(familyError(e));
      });
    return () => {
      live = false;
    };
  }, [open, dojoId, studentId, period, reload]);
  async function save(publish: boolean) {
    if (!data) return;
    if (
      !window.confirm(
        publish
          ? "¿Publicar este informe para el alumno y sus apoderados?"
          : "¿Guardar como borrador privado? Si ya estaba publicado, dejará de ser visible para la familia.",
      )
    )
      return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await api.post<ReportDraft>(reportPath(dojoId, studentId), {
        period,
        summary,
        goals,
        publish,
        expectedUpdatedAt: data.report?.updatedAt,
      });
      setData(r.data);
      setDirty(false);
      setMessage(
        publish
          ? "Informe publicado para la familia."
          : "Borrador privado guardado.",
      );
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
      <summary>Informe mensual para la familia</summary>
      <div className="stack">
        <p>
          Comparte avances y próximos objetivos. Las notas privadas y los datos
          de salud no se incluyen.
        </p>
        <label>
          Mes
          <input
            className="input"
            type="month"
            value={period}
            disabled={busy}
            onChange={(e) => {
              if (
                !dirty ||
                window.confirm(
                  "¿Cambiar de mes y descartar los cambios sin guardar?",
                )
              )
                setPeriod(e.target.value);
            }}
          />
        </label>
        {error ? (
          <p role="alert">
            {error}{" "}
            <button
              className="button ghost"
              disabled={busy}
              onClick={() => {
                if (
                  !dirty ||
                  window.confirm(
                    "¿Descartar los cambios sin guardar y volver a cargar?",
                  )
                )
                  setReload((v) => v + 1);
              }}
            >
              Volver a cargar
            </button>
          </p>
        ) : null}
        {message ? <p role="status">{message}</p> : null}
        {data ? (
          <>
            <p>{data.report?.publishedAt ? "Publicado" : "Borrador privado"}</p>
            <Stats stats={data.preview} />
            <fieldset disabled={busy || !canEdit}>
              <label>
                Avances y comentarios
                <textarea
                  className="input"
                  rows={5}
                  maxLength={2000}
                  value={summary}
                  onChange={(e) => {
                    setSummary(e.target.value);
                    setDirty(true);
                  }}
                />
              </label>
              <label>
                Próximos objetivos
                <textarea
                  className="input"
                  rows={3}
                  maxLength={1000}
                  value={goals}
                  onChange={(e) => {
                    setGoals(e.target.value);
                    setDirty(true);
                  }}
                />
              </label>
              <div className="actionBar">
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => void save(false)}
                >
                  Guardar borrador
                </button>
                <button
                  className="button"
                  type="button"
                  disabled={!summary.trim() || !goals.trim()}
                  onClick={() => void save(true)}
                >
                  Publicar para la familia
                </button>
              </div>
            </fieldset>
            {!canEdit ? (
              <p>El profesor a cargo puede guardar y publicar este informe.</p>
            ) : null}
          </>
        ) : null}
      </div>
    </details>
  );
}
export default function FamilyReports({
  dojoId,
  studentId,
}: {
  dojoId: string;
  studentId: string;
}) {
  const [retry, setRetry] = useState(0);
  const load = useCallback(async () => (await api.get<FamilyReport[]>(`/family-operations/reports/${dojoId}/${studentId}`)).data, [dojoId, studentId]);
  const { data: reports, error: loadError } = useAsyncResource(load, true, retry);
  const error = loadError ? familyError(loadError) : '';
  return (
    <section className="card stack">
      <h3>Informes del profesor</h3>
      {error ? (
        <p role="alert">
          {error}{" "}
          <button
            className="button ghost"
            onClick={() => setRetry((v) => v + 1)}
          >
            Reintentar
          </button>
        </p>
      ) : !reports ? (
        <p>Cargando informes…</p>
      ) : !reports.length ? (
        <p>El profesor aún no ha publicado informes.</p>
      ) : (
        reports.map((r) => (
          <details key={r.id}>
            <summary>Informe de {r.period}</summary>
            <Stats stats={r.snapshot} />
            <h4>Avances y comentarios</h4>
            <p style={{ whiteSpace: "pre-wrap" }}>{r.summary}</p>
            <h4>Próximos objetivos</h4>
            <p style={{ whiteSpace: "pre-wrap" }}>{r.goals}</p>
            <small>
              Publicado: {new Date(r.publishedAt!).toLocaleDateString("es-CL")}{" "}
              · Datos al{" "}
              {new Date(r.snapshot.capturedAt).toLocaleDateString("es-CL")}
            </small>
          </details>
        ))
      )}
    </section>
  );
}
