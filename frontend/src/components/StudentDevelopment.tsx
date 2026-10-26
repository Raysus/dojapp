import { useSelectionReset } from '../hooks/useSelectionReset';
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api } from "../api/axios";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { familyError } from "../services/family-operations.service";
const path = (d: string, s: string) => `/dojos/${d}/students/${s}/development`;
const date = (v: string) =>
  new Date(v).toLocaleString("es-CL", { timeZone: "America/Santiago" });
const day = (v: string) => v.slice(0, 10).split("-").reverse().join("/");
const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "America/Santiago" });
const LABEL: Record<string, string> = {
  ACTIVE: "En trabajo",
  ACHIEVED: "Logrado",
  PAUSED: "En pausa",
};
function Panel<T>({
  title,
  url,
  children,
}: {
  title: string;
  url: string;
  children: (
    data: T,
    save: (suffix: string, body?: unknown) => Promise<boolean>,
    busy: boolean,
  ) => ReactNode;
}) {
  const online = useNetworkStatus(),
    [open, setOpen] = useState(false),
    [data, setData] = useState<T | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [version, setVersion] = useState(0),
    [notice, setNotice] = useState("");
  useSelectionReset([url, open, online, version], () => {
    setData(null);
    setError('');
  });
  useEffect(() => {
    let live = true;

    if (open && online)
      api
        .get<T>(url)
        .then((r) => {
          if (live) setData(r.data);
        })
        .catch((e) => {
          if (live) setError(familyError(e));
        });
    return () => {
      live = false;
    };
  }, [url, open, online, version]);
  const save = async (suffix: string, body?: unknown) => {
    if (!online || busy) return false;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.post(`${url}${suffix}`, body);
      setVersion((v) => v + 1);
      setNotice("Guardado correctamente.");
      return true;
    } catch (e) {
      setError(familyError(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card">
      <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>
          <strong>{title}</strong>
        </summary>
        {open ? (
          <div style={{ marginTop: 16 }}>
            {!online ? (
              <p role="status">
                Necesitas conexión para consultar la información vigente y
                guardar cambios.
              </p>
            ) : (
              <>
                <button
                  className="button ghost"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setNotice("");
                    setVersion((v) => v + 1);
                  }}
                >
                  Actualizar
                </button>
                {error ? (
                  <p className="alert error" role="alert">
                    {error}
                  </p>
                ) : null}
                {notice ? <p role="status">{notice}</p> : null}
                {data ? (
                  children(data, save, busy)
                ) : !error ? (
                  <p role="status">Cargando…</p>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </details>
    </section>
  );
}
type Pickup = {
  authorizedBy: string;
  id: string;
  name: string;
  relationship: string;
  validUntil: string;
  valid: boolean;
  revokedAt: string | null;
  canRevoke: boolean;
  collections: Array<{
    id: string;
    collectedAt: string;
    voidedAt: string | null;
    voidReason: string | null;
    recordedBy: string;
    voidedBy: string | null;
  }>;
};
type Pickups = {
  minor: boolean;
  canCreate: boolean;
  canCollect: boolean;
  items: Pickup[];
};
export function PickupCard({
  dojoId,
  studentId,
}: {
  dojoId: string;
  studentId: string;
}) {
  return (
    <Panel<Pickups>
      key={`${dojoId}:${studentId}`}
      title="Retiro autorizado"
      url={`${path(dojoId, studentId)}/pickups`}
    >
      {(data, save, busy) => (
        <>
          <p>
            Las personas autorizadas no reciben acceso a la cuenta ni a los
            datos del alumno. Antes de entregar al menor, el instructor debe
            comprobar la identidad presencialmente.
          </p>
          {!data.minor ? (
            <p>
              Disponible para menores de 18 años con fecha de nacimiento
              registrada en la ficha.
            </p>
          ) : null}
          {data.canCreate ? (
            <details>
              <summary>Autorizar a una persona</summary>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget,
                    f = new FormData(form);
                  if (
                    await save("", {
                      name: f.get("name"),
                      relationship: f.get("relationship"),
                      validUntil: f.get("validUntil"),
                    })
                  )
                    form.reset();
                }}
              >
                <label>
                  Nombre completo
                  <input
                    className="input"
                    name="name"
                    required
                    minLength={3}
                    maxLength={120}
                    autoComplete="off"
                  />
                </label>
                <label>
                  Relación con el alumno
                  <input
                    className="input"
                    name="relationship"
                    required
                    minLength={2}
                    maxLength={80}
                    placeholder="Por ejemplo: abuela"
                  />
                </label>
                <label>
                  Válida hasta (inclusive)
                  <input
                    className="input"
                    name="validUntil"
                    type="date"
                    min={today()}
                    required
                  />
                </label>
                <p className="muted">
                  Puedes revocar tus autorizaciones cuando quieras. También
                  dejan de ser válidas si se elimina tu vínculo como apoderado.
                </p>
                <button className="button" disabled={busy}>
                  Guardar autorización
                </button>
              </form>
            </details>
          ) : data.minor ? (
            <p className="muted">
              Las nuevas autorizaciones las registra el apoderado desde su
              cuenta.
            </p>
          ) : null}
          {!data.items.length ? (
            <p>No hay personas autorizadas registradas.</p>
          ) : (
            <ul className="content-list">
              {data.items.map((row) => (
                <li key={row.id}>
                  <strong>{row.name}</strong>
                  <p>Autorizó: {row.authorizedBy}</p>
                  <p>
                    {row.relationship} · Hasta {day(row.validUntil)} ·{" "}
                    {row.valid
                      ? "Vigente"
                      : row.revokedAt
                        ? "Revocada"
                        : "No vigente"}
                  </p>
                  {row.canRevoke ? (
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            `¿Revocar la autorización de ${row.name}?`,
                          )
                        )
                          void save(`/${row.id}/revoke`);
                      }}
                    >
                      Revocar
                    </button>
                  ) : null}
                  {row.valid && data.canCollect ? (
                    <button
                      className="button"
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            `¿Comprobaste presencialmente la identidad de ${row.name} y confirmas el retiro del alumno ahora?`,
                          )
                        )
                          void save(`/${row.id}/collect`);
                      }}
                    >
                      Registrar retiro ahora
                    </button>
                  ) : null}
                  {row.collections.length ? (
                    <details>
                      <summary>
                        Retiros registrados ({row.collections.length})
                      </summary>
                      <ul>
                        {row.collections.map((c) => (
                          <li key={c.id}>
                            {date(c.collectedAt)} · Registró: {c.recordedBy}
                            {c.voidedAt ? (
                              ` · Anulado: ${c.voidReason}`
                            ) : data.canCollect ? (
                              <button
                                className="button ghost"
                                disabled={busy}
                                onClick={() => {
                                  const reason = window.prompt(
                                    "Motivo de la corrección (queda visible en el historial):",
                                  );
                                  if (reason?.trim())
                                    void save(`/collections/${c.id}/void`, {
                                      reason,
                                    });
                                }}
                              >
                                Anular registro erróneo
                              </button>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <p className="muted">
            Se muestran las últimas 100 autorizaciones y hasta 20 retiros por
            persona. Los retiros guardados conservan su historial.
          </p>
        </>
      )}
    </Panel>
  );
}
type Goal = {
  id: string;
  title: string;
  description: string;
  status: string;
  dueDate: string | null;
  updatedAt: string;
  reviews: Array<{
    id: string;
    note: string;
    status: string;
    createdAt: string;
  }>;
};
type Goals = { canEdit: boolean; items: Goal[] };
function GoalReview({
  row,
  save,
  busy,
}: {
  row: Goal;
  save: (suffix: string, body?: unknown) => Promise<boolean>;
  busy: boolean;
}) {
  const [status, setStatus] = useState(row.status),
    [note, setNote] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (
      await save(`/${row.id}/reviews`, {
        status,
        note,
        expectedUpdatedAt: row.updatedAt,
      })
    )
      setNote("");
  }
  return (
    <details>
      <summary>Registrar avance</summary>
      <form onSubmit={submit}>
        <label>
          Estado
          <select
            className="input"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            {Object.entries(LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label>
          Qué avanzó y qué practicar
          <textarea
            className="input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            required
            minLength={3}
            maxLength={1000}
          />
        </label>
        <button className="button" disabled={busy}>
          Guardar avance
        </button>
      </form>
    </details>
  );
}
export function LearningGoals({
  dojoId,
  studentId,
}: {
  dojoId: string;
  studentId: string;
}) {
  return (
    <Panel<Goals>
      key={`${dojoId}:${studentId}`}
      title="Objetivos de entrenamiento"
      url={`${path(dojoId, studentId)}/goals`}
    >
      {(data, save, busy) => (
        <>
          <p>
            Metas acordadas con el instructor y avances que también pueden
            consultar el alumno y sus apoderados. Cada objetivo mantiene su
            historial.
          </p>
          {data.canEdit ? (
            <details>
              <summary>Agregar un objetivo</summary>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget,
                    f = new FormData(form);
                  if (
                    await save("", {
                      title: f.get("title"),
                      description: f.get("description"),
                      ...(f.get("dueDate")
                        ? { dueDate: f.get("dueDate") }
                        : {}),
                    })
                  )
                    form.reset();
                }}
              >
                <label>
                  Objetivo
                  <input
                    className="input"
                    name="title"
                    required
                    minLength={3}
                    maxLength={120}
                    placeholder="Por ejemplo: mejorar el equilibrio en los giros"
                  />
                </label>
                <label>
                  Cómo trabajarlo y reconocer el avance
                  <textarea
                    className="input"
                    name="description"
                    required
                    minLength={5}
                    maxLength={1000}
                  />
                </label>
                <label>
                  Fecha de revisión (opcional)
                  <input
                    className="input"
                    name="dueDate"
                    type="date"
                    min={today()}
                  />
                </label>
                <p className="muted">
                  Estos textos son visibles para la familia. Evita información
                  médica o privada.
                </p>
                <button className="button" disabled={busy}>
                  Crear objetivo
                </button>
              </form>
            </details>
          ) : null}
          {!data.items.length ? (
            <p>Aún no hay objetivos registrados.</p>
          ) : (
            <ul className="content-list">
              {data.items.map((row) => (
                <li key={row.id}>
                  <strong>{row.title}</strong>
                  <p>
                    {LABEL[row.status]}
                    {row.dueDate ? ` · Revisión: ${day(row.dueDate)}` : ""}
                  </p>
                  <p style={{ whiteSpace: "pre-wrap" }}>{row.description}</p>
                  {data.canEdit ? (
                    <GoalReview
                      key={`${row.id}:${row.updatedAt}`}
                      row={row}
                      save={save}
                      busy={busy}
                    />
                  ) : null}
                  <details>
                    <summary>Historial de avances</summary>
                    <ul>
                      {row.reviews.map((r) => (
                        <li key={r.id}>
                          <p>
                            {date(r.createdAt)} · {LABEL[r.status]}
                          </p>
                          <p style={{ whiteSpace: "pre-wrap" }}>{r.note}</p>
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          )}
          <p className="muted">
            Últimos 100 objetivos y 30 registros por objetivo. Un objetivo
            logrado no cambia el grado ni convoca a examen automáticamente.
          </p>
        </>
      )}
    </Panel>
  );
}
const TECHNICAL: Record<string, string> = {
  BASICS: "Técnicas básicas (kihon)",
  FORMS: "Formas o secuencias (kata)",
  APPLICATION: "Aplicación y trabajo con compañero",
  CONDUCT: "Conducta, seguridad y comprensión",
};
type Readiness = {
  canEdit: boolean;
  target: { id: string; name: string } | null;
  participation: string;
  checks: string[];
  note: string;
  gradeSince: string | null;
  updatedAt: string | null;
  reviewedAt: string | null;
  ready: boolean;
  evaluation: {
    requirements: {
      configured: boolean;
      met: boolean;
      items: Array<{
        key: string;
        required: number;
        current: number | null;
        met: boolean;
      }>;
      gaps: string[];
    } | null;
  } | null;
};
function ReadinessForm({
  data,
  save,
  busy,
}: {
  data: Readiness;
  save: (suffix: string, body?: unknown) => Promise<boolean>;
  busy: boolean;
}) {
  const [checks, setChecks] = useState(data.checks),
    [note, setNote] = useState(data.note);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save("", {
          gradeId: data.target!.id,
          gradeSince: data.gradeSince,
          checks,
          note,
          ...(data.updatedAt ? { expectedUpdatedAt: data.updatedAt } : {}),
        });
      }}
    >
      <fieldset disabled={!data.canEdit || busy}>
        <legend>Revisión técnica del instructor</legend>
        {Object.entries(TECHNICAL).map(([v, l]) => (
          <label key={v} style={{ display: "block", margin: "10px 0" }}>
            <input
              type="checkbox"
              checked={checks.includes(v)}
              onChange={(e) =>
                setChecks((x) =>
                  e.target.checked ? [...x, v] : x.filter((c) => c !== v),
                )
              }
            />{" "}
            {l}
          </label>
        ))}
        <label>
          Qué falta preparar
          <textarea
            className="input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
          />
        </label>
      </fieldset>
      {data.canEdit ? (
        <button className="button" disabled={busy}>
          Guardar revisión técnica
        </button>
      ) : null}
    </form>
  );
}
export function ExamReadiness({
  dojoId,
  studentId,
}: {
  dojoId: string;
  studentId: string;
}) {
  return (
    <Panel<Readiness>
      key={`${dojoId}:${studentId}`}
      title="Preparación para examen"
      url={`${path(dojoId, studentId)}/exam-readiness`}
    >
      {(data, save, busy) => (
        <>
          <p>
            Orientación para preparar el próximo examen. La convocatoria y el
            resultado los decide el instructor mediante el proceso habitual.
          </p>
          {!data.target ? (
            <p>
              No hay un próximo grado disponible. Revisa el grado actual y el
              catálogo de la escuela.
            </p>
          ) : (
            <>
              <h4>Próximo grado: {data.target.name}</h4>
              <p role="status">
                {data.ready
                  ? "Revisión completa según los requisitos registrados."
                  : "Hay preparación pendiente de revisar o completar."}
              </p>
              <p>
                Participación y lesiones:{" "}
                {data.participation === "ACTIVE"
                  ? "autorizaciones obligatorias vigentes"
                  : "faltan autorizaciones obligatorias vigentes"}
                . La autorización de imagen es opcional.
              </p>
              {data.evaluation?.requirements?.configured ? (
                <ul>
                  {data.evaluation.requirements.items.map((r) => (
                    <li key={r.key}>
                      {
                        (
                          {
                            months: "Meses en el grado",
                            classes: "Clases desde el grado actual",
                            age: "Edad mínima",
                          } as Record<string, string>
                        )[r.key]
                      }
                      : {r.current ?? "sin registrar"} / {r.required} ·{" "}
                      {r.met ? "Cumple" : "Pendiente"}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  La escuela no ha configurado mínimos de edad, tiempo o clases
                  para este grado.
                </p>
              )}
              <ReadinessForm
                key={`${data.target.id}:${data.updatedAt ?? "new"}`}
                data={data}
                save={save}
                busy={busy}
              />
              {data.reviewedAt ? (
                <p className="muted">
                  Revisión técnica guardada: {date(data.reviewedAt)}.
                </p>
              ) : (
                <p className="muted">
                  Aún no hay revisión técnica guardada para esta etapa.
                </p>
              )}
              <p className="muted">
                Cuando esté preparado, el profesor podrá convocarlo desde su
                ficha.
              </p>
            </>
          )}
        </>
      )}
    </Panel>
  );
}
