import { useOperation } from '../hooks/useOperation';
import { useState } from "react";
import { api } from "../api/axios";
import { familyError } from "../services/family-operations.service";
import { todayInChile } from "../utils/eventFormat";
import { OperationStatus } from "./ContinuityTools";
const states: Record<string, string> = {
  CURRENT: "Vigente",
  EXPIRING: "Vence dentro de 30 días",
  EXPIRED: "Vencido",
  MISSING: "Falta adjuntar",
  OPTIONAL: "Opcional",
  PENDING: "Pendiente de revisión",
  ACCEPTED: "Aceptado",
  REUPLOAD: "Necesita corrección",
  SUPERSEDED: "Versión anterior",
};
type Requirement = {
  id: string;
  title: string;
  required: boolean;
  expiryRequired: boolean;
  state: string;
  pending: boolean;
  correction: boolean;
};
type Doc = {
  id: string;
  requirementId: string | null;
  name: string;
  status: string;
  reviewNote: string | null;
  withdrawnAt: string | null;
  validUntil: string | null;
  updatedAt: string;
};
export function DocumentNotices({ dojoId }: { dojoId: string }) {
  const base = `/dojos/${dojoId}/document-notices`,
    r = useOperation<{ enabled: boolean }>(base);
  return (
    <div>
      <OperationStatus r={r} />
      {r.data ? (
        <label>
          <input
            type="checkbox"
            checked={r.data.enabled}
            disabled={r.busy || !r.online}
            onChange={(e) =>
              void r.act(base, { enabled: e.target.checked }, "put")
            }
          />{" "}
          Recibir avisos de documentos por revisar o próximos a vencer
        </label>
      ) : null}
      <p className="muted">
        Opcional. Requiere tener activadas las notificaciones del sitio en este
        dispositivo. Los avisos no incluyen nombres ni detalles de documentos.
      </p>
    </div>
  );
}
export function StudentDocuments({
  dojoId,
  studentId,
  staff = false,
  revision = 0,
  onChanged,
}: {
  dojoId: string;
  studentId: string;
  staff?: boolean;
  revision?: number;
  onChanged?: () => void;
}) {
  const base = staff
      ? `/dojos/${dojoId}/management/student-documents/${studentId}`
      : `/student-operations/${dojoId}/${studentId}/documents`,
    r = useOperation<{
      requirements: Requirement[];
      files: Doc[];
      canUpload: boolean;
    }>(base, revision);
  const [requirement, setRequirement] = useState(""),
    [withdraw, setWithdraw] = useState<string | null>(null),
    [downloading, setDownloading] = useState(false);
  const download = async (d: Doc) => {
    if (!r.online || downloading) return;
    setDownloading(true);
    try {
      const res = await api.get<Blob>(`${base}/${d.id}/download`, {
          responseType: "blob",
        }),
        url = URL.createObjectURL(res.data),
        a = document.createElement("a");
      a.href = url;
      a.download = d.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      r.setError(familyError(e));
    } finally {
      setDownloading(false);
    }
  };
  return (
    <section className="card stack">
      <h2>Documentos del alumno</h2>
      <p>
        Consulta los requisitos, adjunta una renovación y revisa la respuesta de
        la escuela. Son archivos privados. Las autorizaciones para participar,
        lesiones e imagen se gestionan por separado.
      </p>
      <OperationStatus r={r} />
      {r.data ? (
        <>
          <ul>
            {r.data.requirements.map((q) => (
              <li key={q.id}>
                <strong>{q.title}</strong> ·{" "}
                {q.required ? "Obligatorio" : "Opcional"} · {states[q.state]}
                {q.pending && q.state !== "PENDING"
                  ? " · Renovación por revisar"
                  : ""}
                {q.correction ? " · Hay un archivo que debes corregir" : ""}
              </li>
            ))}
          </ul>
          {!r.data.requirements.length ? (
            <p>
              La escuela todavía no ha habilitado requisitos para sus alumnos
              matriculados.
            </p>
          ) : null}
          {r.data.canUpload && r.data.requirements.length ? (
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget,
                  body = new FormData(form);
                if (!body.get("validUntil")) body.delete("validUntil");
                if (await r.act(base, body)) {
                  form.reset();
                  setRequirement("");
                }
              }}
            >
              <label className="fieldLabel">
                Documento que deseas renovar
                <select
                  className="input"
                  name="requirementId"
                  value={requirement}
                  onChange={(e) => setRequirement(e.target.value)}
                  required
                >
                  <option value="">Selecciona un requisito</option>
                  {r.data.requirements.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fieldLabel">
                Archivo PDF, JPG o PNG (máximo 3 MB)
                <input
                  className="input"
                  type="file"
                  name="file"
                  accept="application/pdf,image/jpeg,image/png"
                  required
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    if (file && file.size > 3 * 1024 * 1024) {
                      e.currentTarget.value = "";
                      r.setError(
                        "El archivo supera los 3 MB. Reduce su tamaño antes de adjuntarlo.",
                      );
                    }
                  }}
                />
              </label>
              <label className="fieldLabel">
                Fecha de vencimiento
                {r.data.requirements.find((q) => q.id === requirement)
                  ?.expiryRequired
                  ? " (obligatoria)"
                  : " (si corresponde)"}
                <input
                  className="input"
                  type="date"
                  name="validUntil"
                  min={todayInChile()}
                  required={
                    r.data.requirements.find((q) => q.id === requirement)
                      ?.expiryRequired ?? false
                  }
                />
              </label>
              <button className="button" disabled={r.busy || !r.online}>
                Adjuntar para revisión
              </button>
            </form>
          ) : !staff && !r.data.canUpload ? (
            <p>
              Los documentos de los menores y perfiles gestionados deben ser
              adjuntados por su apoderado adulto.
            </p>
          ) : null}
          {!staff && r.data.canUpload ? (
            <DocumentNotices dojoId={dojoId} />
          ) : null}
          <details>
            <summary>Archivos y revisiones ({r.data.files.length})</summary>
            {r.data.files.map((d) => (
              <article className="card stack" key={d.id}>
                <strong>
                  {d.name} · {d.withdrawnAt ? "Retirado" : states[d.status]}
                </strong>
                {d.validUntil ? (
                  <p>
                    Vence:{" "}
                    {d.validUntil.slice(0, 10).split("-").reverse().join("/")}
                  </p>
                ) : null}
                {d.reviewNote ? (
                  <p>Observación de la escuela: {d.reviewNote}</p>
                ) : null}
                {!d.withdrawnAt ? (
                  <>
                    <button
                      className="button secondary"
                      disabled={!r.online || downloading}
                      onClick={() => void download(d)}
                    >
                      Descargar archivo privado
                    </button>
                    {!staff && r.data!.canUpload ? (
                      <>
                        {withdraw === d.id ? (
                          <div role="alert">
                            <p>
                              Retirar el archivo puede dejar un requisito sin
                              acreditar. Se conserva su registro de revisión.
                            </p>
                            <button
                              className="button"
                              disabled={r.busy || !r.online}
                              onClick={async () => {
                                if (await r.act(`${base}/${d.id}/withdraw`))
                                  setWithdraw(null);
                              }}
                            >
                              Confirmar retiro
                            </button>
                            <button
                              className="button secondary"
                              onClick={() => setWithdraw(null)}
                            >
                              Volver
                            </button>
                          </div>
                        ) : (
                          <button
                            className="button secondary"
                            onClick={() => setWithdraw(d.id)}
                          >
                            Retirar archivo
                          </button>
                        )}
                      </>
                    ) : null}
                    {staff && ["PENDING", "REUPLOAD"].includes(d.status) ? (
                      <form
                        className="stack"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const v = Object.fromEntries(
                            new FormData(e.currentTarget).entries(),
                          );
                          if (
                            await r.act(`${base}/${d.id}/review`, {
                              ...v,
                              expectedUpdatedAt: d.updatedAt,
                            })
                          )
                            onChanged?.();
                        }}
                      >
                        <label className="fieldLabel">
                          Revisión
                          <select className="input" name="status">
                            <option value="ACCEPTED">Aceptar documento</option>
                            <option value="REUPLOAD">Pedir corrección</option>
                          </select>
                        </label>
                        <label className="fieldLabel">
                          Observación
                          <textarea
                            className="input"
                            name="note"
                            maxLength={500}
                            placeholder="Para pedir corrección, explica qué debe cambiar."
                          />
                        </label>
                        <button
                          className="button"
                          disabled={!r.online || r.busy}
                        >
                          Guardar revisión
                        </button>
                      </form>
                    ) : null}
                  </>
                ) : null}
              </article>
            ))}
          </details>
        </>
      ) : null}
    </section>
  );
}
type BoardItem = {
  id: string;
  name: string;
  missing: number;
  expired: number;
  expiring: number;
  pending: number;
};
export function StudentDocumentsManager({ dojoId }: { dojoId: string }) {
  const base = `/dojos/${dojoId}/management`,
    r = useOperation<{ items: BoardItem[] }>(`${base}/student-documents`),
    [selected, setSelected] = useState(""),
    [documentRevision, setDocumentRevision] = useState(0),
    q = useOperation<
      { id: string; title: string; forStudents: boolean; required: boolean }[]
    >(`${base}/requirements`);
  return (
    <section className="stack">
      <h2>Renovación de documentos</h2>
      <p>
        Activa para alumnos matriculados los requisitos que quieres seguir.
        Habilitarlos no suspende alumnos ni modifica sus autorizaciones. Los
        archivos aceptados durante la inscripción se conservan al matricular.
      </p>
      <OperationStatus r={r} />
      <OperationStatus r={q} />
      <details className="card">
        <summary>Elegir requisitos para alumnos matriculados</summary>
        {q.data?.map((v) => (
          <label className="fieldLabel" key={v.id}>
            <span>
              <input
                type="checkbox"
                checked={v.forStudents}
                disabled={q.busy || !q.online}
                onChange={async (e) => {
                  if (
                    await q.act(
                      `${base}/requirements/${v.id}/student-scope`,
                      { enabled: e.target.checked },
                      "put",
                    )
                  ) {
                    r.refresh();
                    setDocumentRevision((v) => v + 1);
                  }
                }}
              />{" "}
              {v.title} · {v.required ? "Obligatorio" : "Opcional"}
            </span>
          </label>
        ))}
        {q.data && !q.data.length ? (
          <p>
            Crea primero los requisitos desde Inscripciones → Configuración.
          </p>
        ) : null}
      </details>
      <DocumentNotices dojoId={dojoId} />
      <button
        className="button secondary"
        disabled={!r.online || r.busy}
        onClick={() => {
          r.refresh();
          setDocumentRevision((v) => v + 1);
        }}
      >
        Actualizar estado documental
      </button>
      {r.data ? (
        <>
          <label className="fieldLabel">
            Alumno
            <select
              className="input"
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">Selecciona un alumno</option>
              {r.data.items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name} · {i.pending} por revisar · {i.expired} vencidos ·{" "}
                  {i.expiring} próximos · {i.missing} sin adjuntar
                </option>
              ))}
            </select>
          </label>
          {selected && r.data.items.some((i) => i.id === selected) ? (
            <StudentDocuments
              key={`${dojoId}:${selected}`}
              dojoId={dojoId}
              studentId={selected}
              revision={documentRevision}
              onChanged={r.refresh}
              staff
            />
          ) : null}
        </>
      ) : null}
    </section>
  );
}
