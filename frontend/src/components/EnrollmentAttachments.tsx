import { useSelectionReset } from '../hooks/useSelectionReset';
import type { Requirement } from "./ManagementExtensions";
import { todayInChile } from "../utils/eventFormat";
import { useEffect, useState } from "react";
import { api } from "../api/axios";
import { familyError } from "../services/family-operations.service";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
type Doc = {
  id: string;
  requirementId: string | null;
  validUntil: string | null;
  name: string;
  size: number;
  mime: string;
  status: string;
  reviewNote: string | null;
  updatedAt: string;
};
const labels: Record<string, string> = {
  PENDING: "Pendiente de revisión",
  ACCEPTED: "Aceptado",
  REUPLOAD: "Necesita corrección",
};
async function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function EnrollmentAttachments({
  token,
  dojoId,
  enrollmentId,
  editable = true,
  onUpdated,
}: {
  token?: string;
  dojoId?: string;
  enrollmentId?: string;
  editable?: boolean;
  onUpdated?: () => Promise<void>;
}) {
  const publicMode = !!token,
    base = publicMode
      ? "/public/enrollments/documents"
      : `/dojos/${dojoId}/enrollments/${enrollmentId}/documents`,
    online = useNetworkStatus();
  const [open, setOpen] = useState(publicMode),
    [docs, setDocs] = useState<Doc[] | null>(null),
    [requirements, setRequirements] = useState<Requirement[]>([]),
    [requirementId, setRequirementId] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [retry, setRetry] = useState(0);
  useSelectionReset([open, online, base, token, retry, publicMode, dojoId], () => {
    setDocs(null);
    setError('');
  });
  useEffect(() => {
    let live = true;

    if (open && online) {
      const request = publicMode
        ? api.post<Doc[]>(`${base}/list`, { token })
        : api.get<Doc[]>(base);
      Promise.all([
        request,
        publicMode
          ? api.post<Requirement[]>(`${base}/requirements`, { token })
          : api.get<Requirement[]>(`/dojos/${dojoId}/management/requirements`),
      ])
        .then(([r, q]) => {
          if (live) {
            setDocs(r.data);
            setRequirements(q.data);
          }
        })
        .catch((e) => {
          if (live) setError(familyError(e));
        });
    }
    return () => {
      live = false;
    };
  }, [open, online, base, token, retry, publicMode, dojoId]);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      setRetry((n) => n + 1);
      setNotice("Documento actualizado.");
      await onUpdated?.();
      return true;
    } catch (e) {
      setError(familyError(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <details
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      className="card stack"
    >
      <summary>Documentos de la inscripción</summary>
      {open ? (
        <>
          <p>
            Adjunta solo los documentos solicitados por la escuela: PDF, JPG o PNG,
            hasta 3 MB por archivo y cinco documentos activos (hasta 15 archivos
            contando reemplazos). Los archivos son privados y se descargan para
            revisarlos.
          </p>
          {requirements.length ? (
            <section>
              <h3>Documentos solicitados</h3>
              <ul>
                {requirements.map((q) => {
                  const valid = docs?.some(
                    (d) =>
                      d.requirementId === q.id &&
                      d.status === "ACCEPTED" &&
                      (!d.validUntil ||
                        d.validUntil.slice(0, 10) >= todayInChile()) &&
                      (!q.expiryRequired || !!d.validUntil),
                  );
                  return (
                    <li key={q.id}>
                      {q.title} · {q.required ? "Obligatorio" : "Opcional"} ·{" "}
                      {valid ? "Aceptado y vigente" : "Por completar o revisar"}
                      {q.expiryRequired ? " · Requiere vencimiento" : ""}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          {!online ? (
            <p role="status">
              Necesitas conexión para consultar o adjuntar documentos.
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="alert error">
              {error}
            </p>
          ) : null}
          {notice ? <p role="status">{notice}</p> : null}
          {publicMode && online ? (
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget,
                  body = new FormData(form);
                body.set("token", token!);
                if (!body.get("requirementId")) body.delete("requirementId");
                if (!body.get("validUntil")) body.delete("validUntil");
                if (await run(() => api.post(base, body))) form.reset();
              }}
            >
              <label className="fieldLabel">
                Tipo de documento
                <select
                  className="input"
                  name="requirementId"
                  value={requirementId}
                  onChange={(e) => setRequirementId(e.target.value)}
                >
                  <option value="">Documento adicional solicitado</option>
                  {requirements.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.title}
                      {q.required ? " (obligatorio)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fieldLabel">
                Válido hasta
                <input
                  className="input"
                  name="validUntil"
                  type="date"
                  min={todayInChile()}
                  required={requirements.some(
                    (q) => q.id === requirementId && q.expiryRequired,
                  )}
                />
              </label>
              <label className="fieldLabel">
                Documento
                <input
                  className="input"
                  name="file"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png"
                  required
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    if (file && file.size > 3 * 1024 * 1024) {
                      e.currentTarget.value = "";
                      setError(
                        "El archivo supera los 3 MB. Reduce su tamaño antes de adjuntarlo.",
                      );
                    }
                  }}
                />
              </label>
              <button
                className="button"
                disabled={busy || (docs?.length ?? 0) >= 5}
              >
                Adjuntar documento
              </button>
            </form>
          ) : null}
          {docs?.length === 0 ? (
            <p>No hay documentos adjuntos.</p>
          ) : (
            docs?.map((d) => (
              <article className="stack" key={d.id}>
                <strong>{d.name}</strong>
                <p>
                  {requirements.find((q) => q.id === d.requirementId)?.title ??
                    "Documento adicional"}
                </p>
                {d.validUntil ? (
                  <p role="status">
                    Vence:{" "}
                    {d.validUntil.slice(0, 10).split("-").reverse().join("/")}
                    {d.validUntil.slice(0, 10) < todayInChile()
                      ? " · Vencido: requiere reemplazo"
                      : new Date(d.validUntil).getTime() <=
                          new Date(todayInChile()).getTime() + 30 * 86400000
                        ? " · Próximo a vencer"
                        : ""}
                  </p>
                ) : null}
                <p>
                  {Math.ceil(d.size / 1024)} KB · {labels[d.status]}
                </p>
                {d.reviewNote ? (
                  <p>Observación de la escuela: {d.reviewNote}</p>
                ) : null}
                <div className="actionBar">
                  <button
                    className="button secondary"
                    disabled={busy || !online}
                    onClick={() =>
                      void run(async () => {
                        const r = publicMode
                          ? await api.post(
                              `${base}/${d.id}/download`,
                              { token },
                              { responseType: "blob" },
                            )
                          : await api.get(`${base}/${d.id}/download`, {
                              responseType: "blob",
                            });
                        await saveFile(r.data, d.name);
                      })
                    }
                  >
                    Descargar
                  </button>
                  {publicMode ? (
                    <button
                      className="button ghost"
                      disabled={busy || !online}
                      onClick={() => {
                        if (
                          window.confirm(
                            "¿Retirar este documento de la revisión? Podrás adjuntar el reemplazo.",
                          )
                        )
                          void run(() =>
                            api.post(`${base}/${d.id}/withdraw`, { token }),
                          );
                      }}
                    >
                      Retirar documento
                    </button>
                  ) : null}
                </div>
                {!publicMode && editable ? (
                  <form
                    className="stack"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void run(() =>
                        api.post(`${base}/${d.id}/review`, {
                          status: f.get("status"),
                          note: f.get("note"),
                          expectedUpdatedAt: d.updatedAt,
                        }),
                      );
                    }}
                  >
                    <label className="fieldLabel">
                      Revisión
                      <select
                        className="input"
                        name="status"
                        defaultValue={d.status === "PENDING" ? "" : d.status}
                        required
                      >
                        <option value="">Seleccionar resultado</option>
                        <option value="ACCEPTED">Aceptar documento</option>
                        <option value="REUPLOAD">Solicitar corrección</option>
                      </select>
                    </label>
                    <label className="fieldLabel">
                      Explicación para el responsable
                      <textarea
                        className="input"
                        name="note"
                        defaultValue={d.reviewNote ?? ""}
                        maxLength={500}
                      />
                    </label>
                    <button className="button" disabled={busy || !online}>
                      Guardar revisión
                    </button>
                  </form>
                ) : null}
              </article>
            ))
          )}
          {online && !docs && !error ? (
            <p role="status">Cargando documentos…</p>
          ) : null}
          <p className="muted">
            El responsable puede volver al enlace de confirmación mientras esté
            vigente y la solicitud siga pendiente. Los documentos nuevos deben
            revisarse antes de matricular.
          </p>
        </>
      ) : null}
    </details>
  );
}
