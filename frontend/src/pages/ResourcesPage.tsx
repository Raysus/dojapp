import { useEffect, useRef, useState, type FormEvent } from "react";
import { useParams, Link } from "react-router-dom";
import PageHeader from "../components/ui/PageHeader";
import {
  getResources,
  saveSpace,
  archiveSpace,
  saveResourcePlan,
  withdrawResourcePlan,
  announceResourcePlan,
  type ResourceData,
  type ResourcePlan,
  type PlanInput,
  type TrainingSpace,
} from "../services/resources.service";
import { todayInChile } from "../utils/eventFormat";
import { apiErrorMessage } from "../utils/apiError";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { schoolBack } from "../platform/routes";
import { AnnouncementDelivery } from "../components/AnnouncementChannels";
const endAfter = (start: string, minutes = 60) => {
  const [h, m] = start.split(":").map(Number),
    end = Math.min(1439, h * 60 + m + minutes);
  return `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
};
const blank = () => ({
  slotId: "",
  eventId: "",
  title: "",
  startDate: todayInChile(),
  endDate: todayInChile(),
  startTime: "18:00",
  endTime: "19:00",
  instructorId: "",
  spaceId: "",
  replacement: false,
  note: "",
});
export default function ResourcesPage() {
  const { dojoId = "" } = useParams();
  return <ResourcesContent key={dojoId} dojoId={dojoId} />;
}
function ResourcesContent({ dojoId }: { dojoId: string }) {
  const online = useNetworkStatus(),
    [data, setData] = useState<ResourceData | null>(null),
    [retry, setRetry] = useState(0),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [form, setForm] = useState(blank),
    [editing, setEditing] = useState<ResourcePlan | null>(null),
    [space, setSpace] = useState({ name: "", capacity: "" }),
    [editingSpace, setEditingSpace] = useState<TrainingSpace | null>(null),
    [announcement, setAnnouncement] = useState("");
  const pending = useRef<{ key: string; id: string } | null>(null);
  useEffect(() => {
    let live = true;
    if (online)
      getResources(dojoId)
        .then((result) => {
          if (live) {
            setData(result);
            setError("");
          }
        })
        .catch((e) => {
          if (live)
            setError(
              apiErrorMessage(e) ?? "No se pudo consultar la planificación.",
            );
        });
    return () => {
      live = false;
    };
  }, [dojoId, retry, online]);
  const done = (message: string) => {
    setNotice(message);
    setRetry((n) => n + 1);
  };
  const edit = (row: ResourcePlan) => {
    setEditing(row);
    setForm({
      slotId: row.slotId ?? "",
      eventId: row.eventId ?? "",
      title: row.title,
      startDate:
        row.startDate < todayInChile() ? todayInChile() : row.startDate,
      endDate: row.endDate,
      startTime: row.startTime,
      endTime: endAfter(row.startTime, row.durationMinutes),
      instructorId: row.instructorId ?? "",
      spaceId: row.spaceId ?? "",
      replacement: row.replacement,
      note: row.note,
    });
    setNotice("");
  };
  const savePlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!online || busy || !data) return;
    setBusy(true);
    setError("");
    const payload = {
        ...form,
        slotId: form.slotId || null,
        eventId: form.eventId || null,
        instructorId: form.instructorId || null,
        spaceId: form.spaceId || null,
        expectedVersion: editing?.version ?? null,
      },
      key = JSON.stringify({ ...payload, id: editing?.id });
    if (pending.current?.key !== key)
      pending.current = { key, id: crypto.randomUUID() };
    try {
      await saveResourcePlan(
        dojoId,
        { ...payload, requestId: pending.current.id } as PlanInput,
        editing?.id,
      );
      pending.current = null;
      setEditing(null);
      setForm(blank());
      done(
        "Asignación guardada. Los conflictos se comprobaron antes de confirmar.",
      );
    } catch (e) {
      setError(apiErrorMessage(e) ?? "No se pudo confirmar la asignación.");
    } finally {
      setBusy(false);
    }
  };
  const saveRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !online) return;
    setBusy(true);
    setError("");
    try {
      await saveSpace(
        dojoId,
        {
          name: space.name,
          capacity: space.capacity ? Number(space.capacity) : null,
          expectedVersion: editingSpace?.version ?? null,
        },
        editingSpace?.id,
      );
      setEditingSpace(null);
      setSpace({ name: "", capacity: "" });
      done("Espacio guardado.");
    } catch (e) {
      setError(apiErrorMessage(e) ?? "No se pudo guardar el espacio.");
    } finally {
      setBusy(false);
    }
  };
  const withdraw = async (row: ResourcePlan) => {
    if (
      !online ||
      busy ||
      !window.confirm(
        "¿Retirar esta asignación desde hoy? Se conserva el historial anterior.",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await withdrawResourcePlan(dojoId, row.id, row.version);
      done("Asignación retirada desde hoy.");
    } catch (e) {
      setError(apiErrorMessage(e) ?? "No se pudo retirar la asignación.");
    } finally {
      setBusy(false);
    }
  };
  const announce = async (row: ResourcePlan) => {
    if (
      !online ||
      busy ||
      !window.confirm(
        "¿Publicar un comunicado de reemplazo para los alumnos de esta clase y sus apoderados?",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const result = await announceResourcePlan(dojoId, row.id, row.version);
      setAnnouncement(result.id);
      done(
        "Aviso publicado en Dojirapp para la clase. Los avisos adicionales requieren seleccionar un canal.",
      );
    } catch (e) {
      setError(apiErrorMessage(e) ?? "No se pudo publicar el aviso.");
    } finally {
      setBusy(false);
    }
  };
  const archive = async (row: TrainingSpace) => {
    if (!online || busy || !window.confirm(`¿Archivar el espacio ${row.name}?`))
      return;
    setBusy(true);
    setError("");
    try {
      await archiveSpace(dojoId, row.id, row.version);
      done("Espacio archivado.");
    } catch (e) {
      setError(apiErrorMessage(e) ?? "No se pudo archivar el espacio.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack">
      <PageHeader
        title="Espacios y reemplazos"
        subtitle="Reserva salas y tatamis, asigna docentes y organiza suplencias con control de coincidencias."
        back={schoolBack(dojoId)}
      />
      {error ? (
        <p role="alert" className="alert error">
          {error}
        </p>
      ) : null}
      {notice ? <p role="status">{notice}</p> : null}
      {!online ? (
        <p role="status">
          Necesitas conexión para consultar y confirmar la planificación.
        </p>
      ) : null}
      <button
        className="button ghost"
        type="button"
        disabled={busy || !online}
        onClick={() => setRetry((n) => n + 1)}
      >
        Actualizar planificación
      </button>
      {data ? (
        <>
          {data.warning ? <p role="alert">{data.warning}</p> : null}
          <details className="card stack">
            <summary>Salas y tatamis</summary>
            <form className="stack" onSubmit={(e) => void saveRoom(e)}>
              <h2>{editingSpace ? "Editar espacio" : "Nuevo espacio"}</h2>
              <label className="fieldLabel">
                Nombre del espacio
                <input
                  className="input"
                  required
                  minLength={2}
                  maxLength={80}
                  value={space.name}
                  onChange={(e) => setSpace({ ...space, name: e.target.value })}
                />
              </label>
              <label className="fieldLabel">
                Capacidad (opcional)
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={10000}
                  step={1}
                  value={space.capacity}
                  onChange={(e) =>
                    setSpace({ ...space, capacity: e.target.value })
                  }
                />
              </label>
              <button className="button" disabled={busy || !online}>
                Guardar espacio
              </button>
              {editingSpace ? (
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => {
                    setEditingSpace(null);
                    setSpace({ name: "", capacity: "" });
                  }}
                >
                  Cancelar edición del espacio
                </button>
              ) : null}
            </form>
            <ul className="content-list">
              {data.spaces.map((row) => (
                <li key={row.id}>
                  <strong>{row.name}</strong>
                  {row.capacity ? ` · Capacidad ${row.capacity}` : ""}
                  {row.archivedAt ? (
                    " · Archivado"
                  ) : (
                    <div className="actionBar">
                      <button
                        className="button ghost"
                        type="button"
                        disabled={busy || !online}
                        onClick={() => {
                          setEditingSpace(row);
                          setSpace({
                            name: row.name,
                            capacity: row.capacity?.toString() ?? "",
                          });
                        }}
                      >
                        Editar {row.name}
                      </button>
                      <button
                        className="button ghost"
                        type="button"
                        disabled={busy || !online}
                        onClick={() => void archive(row)}
                      >
                        Archivar {row.name}
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </details>
          <form className="card stack" onSubmit={(e) => void savePlan(e)}>
            <h2>
              {editing ? "Cambiar asignación" : "Nueva asignación o reemplazo"}
            </h2>
            <p>
              Los cambios de asignación se aplican desde hoy y conservan el
              historial. El instructor debe pertenecer al equipo docente
              vigente; esta reserva no concede permisos nuevos.
            </p>
            <label className="fieldLabel">
              Clase
              <select
                className="input"
                value={form.slotId}
                onChange={(e) => {
                  const row = data.slots.find((s) => s.id === e.target.value);
                  setForm({
                    ...form,
                    slotId: e.target.value,
                    eventId: "",
                    title: row?.name ?? "",
                    startTime: row?.startTime ?? form.startTime,
                    endTime:
                      row?.endTime ??
                      endAfter(row?.startTime ?? form.startTime),
                  });
                }}
              >
                <option value="">Reserva de actividad</option>
                {data.slots.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name} · {row.startTime}
                  </option>
                ))}
              </select>
            </label>
            {!form.slotId ? (
              <>
                <label className="fieldLabel">
                  Actividad publicada (opcional)
                  <select
                    className="input"
                    value={form.eventId}
                    onChange={(e) => {
                      const row = data.events.find(
                        (a) => a.id === e.target.value,
                      );
                      setForm({
                        ...form,
                        eventId: e.target.value,
                        title: row?.title ?? form.title,
                        startDate: row?.date ?? form.startDate,
                        endDate: row?.date ?? form.endDate,
                        startTime: row?.time ?? form.startTime,
                        endTime: endAfter(row?.time ?? form.startTime),
                        replacement: false,
                      });
                    }}
                  >
                    <option value="">Reserva independiente</option>
                    {data.events.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.title} · {row.date}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="fieldLabel">
                  Nombre de la actividad
                  <input
                    className="input"
                    required
                    maxLength={120}
                    value={form.title}
                    onChange={(e) =>
                      setForm({ ...form, title: e.target.value })
                    }
                  />
                </label>
              </>
            ) : null}
            <div className="formGrid">
              <label className="fieldLabel">
                Desde
                <input
                  className="input"
                  type="date"
                  required
                  min={data.today}
                  value={form.startDate}
                  disabled={!!form.eventId}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      startDate: e.target.value,
                      ...(!form.slotId ? { endDate: e.target.value } : {}),
                    })
                  }
                />
              </label>
              <label className="fieldLabel">
                Hasta
                <input
                  className="input"
                  type="date"
                  required
                  min={form.startDate}
                  value={form.endDate}
                  disabled={!form.slotId}
                  onChange={(e) =>
                    setForm({ ...form, endDate: e.target.value })
                  }
                />
              </label>
              <label className="fieldLabel">
                Inicio
                <input
                  className="input"
                  type="time"
                  required
                  disabled={
                    !!form.slotId ||
                    !!data.events.find((row) => row.id === form.eventId)?.time
                  }
                  value={form.startTime}
                  onChange={(e) =>
                    setForm({ ...form, startTime: e.target.value })
                  }
                />
              </label>
              <label className="fieldLabel">
                Término
                <input
                  className="input"
                  type="time"
                  required
                  disabled={
                    !!data.slots.find((row) => row.id === form.slotId)?.endTime
                  }
                  value={form.endTime}
                  onChange={(e) =>
                    setForm({ ...form, endTime: e.target.value })
                  }
                />
              </label>
            </div>
            <label className="fieldLabel">
              Instructor
              <select
                className="input"
                value={form.instructorId}
                onChange={(e) =>
                  setForm({ ...form, instructorId: e.target.value })
                }
              >
                <option value="">Sin instructor asignado</option>
                {data.team.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="fieldLabel">
              Espacio
              <select
                className="input"
                value={form.spaceId}
                onChange={(e) => setForm({ ...form, spaceId: e.target.value })}
              >
                <option value="">Sin espacio asignado</option>
                {data.spaces
                  .filter((s) => !s.archivedAt)
                  .map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
              </select>
            </label>
            {form.slotId ? (
              <label className="recordImport-confirm">
                <input
                  type="checkbox"
                  checked={form.replacement}
                  onChange={(e) =>
                    setForm({ ...form, replacement: e.target.checked })
                  }
                />
                <span>Es un reemplazo temporal del instructor habitual</span>
              </label>
            ) : null}
            <label className="fieldLabel">
              Descripción pública para la clase
              <textarea
                className="input"
                required
                maxLength={280}
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
              />
            </label>
            <button className="button" disabled={busy || !online}>
              {busy ? "Comprobando disponibilidad…" : "Guardar asignación"}
            </button>
            {editing ? (
              <button
                className="button ghost"
                type="button"
                disabled={busy}
                onClick={() => {
                  setEditing(null);
                  setForm(blank());
                }}
              >
                Cancelar edición de asignación
              </button>
            ) : null}
          </form>
          {announcement ? (
            <section className="card stack">
              <h2>Enviar avisos del comunicado</h2>
              <AnnouncementDelivery dojoId={dojoId} id={announcement} active />
            </section>
          ) : null}
          <section className="card stack">
            <h2>Asignaciones registradas</h2>
            <p className="muted">
              Últimas 500 asignaciones. Las retiradas conservan su historial.
            </p>
            {data.plans.length ? (
              <ul className="content-list">
                {data.plans.map((row) => (
                  <li key={row.id}>
                    <strong>{row.title}</strong>
                    {row.replacement ? " · Reemplazo temporal" : ""}
                    <p>
                      {row.startDate} al {row.endDate} · {row.startTime} ·{" "}
                      {row.instructor?.name ?? "Sin docente"} ·{" "}
                      {row.space?.name ?? "Sin espacio"}
                    </p>
                    <p>{row.note}</p>
                    {row.cancelledFrom ? (
                      <p>Retirada desde {row.cancelledFrom}.</p>
                    ) : row.endDate >= data.today ? (
                      <div className="actionBar">
                        <button
                          className="button ghost"
                          type="button"
                          disabled={busy || !online}
                          onClick={() => edit(row)}
                        >
                          Editar asignación {row.title}
                        </button>
                        <button
                          className="button ghost"
                          type="button"
                          disabled={busy || !online}
                          onClick={() => void withdraw(row)}
                        >
                          Retirar asignación {row.title}
                        </button>
                        {data.canAnnounce && row.replacement ? (
                          <button
                            className="button secondary"
                            type="button"
                            disabled={busy || !online}
                            onClick={() => void announce(row)}
                          >
                            {row.announcementId
                              ? "Consultar aviso publicado"
                              : "Publicar aviso para esta clase"}
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <p>Período finalizado.</p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No hay asignaciones registradas.</p>
            )}
          </section>
          <section className="card stack">
            <h2>Próximas sesiones reservadas</h2>
            <ul className="content-list">
              {data.sessions.slice(0, 100).map((row, index) => (
                <li key={`${row.date}-${index}`}>
                  <strong>{row.title}</strong> · {row.date} · {row.startTime} a{" "}
                  {row.endTime}
                  <p>
                    {row.spaceName ?? "Sin espacio"} ·{" "}
                    {row.instructorName ?? "Sin docente"}
                  </p>
                </li>
              ))}
            </ul>
          </section>
          <Link to={`/dojos/${dojoId}/horario`}>
            Abrir horario y suspensiones
          </Link>
        </>
      ) : !error ? (
        <p>Cargando planificación…</p>
      ) : null}
    </div>
  );
}
