import { useOperation } from '../hooks/useOperation';
import { useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { OperationStatus } from "./ContinuityTools";

type Status = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CANCELLED";
type Person = { id: string; name: string };
type Maintenance = {
  id: string;
  title: string;
  description: string;
  status: Status;
  itemId: string;
  item: { id: string; name: string; archivedAt: string | null };
  assignedToId: string | null;
  reviewDate: string | null;
  costClp: number;
  createdAt: string;
  updatedAt: string;
};
type Board = {
  rows: Maintenance[];
  nextCursor: string | null;
  items: { id: string; name: string; category: string }[];
  staff: Person[];
};
type HistoryEntry = {
  id: string;
  actorName: string;
  action: string;
  note: string;
  createdAt: string;
  changes: Record<
    string,
    { from: string | number | null; to: string | number | null }
  >;
};
const labels: Record<Status, string> = {
  OPEN: "Pendiente",
  IN_PROGRESS: "En reparación",
  RESOLVED: "Resuelta",
  CANCELLED: "Cancelada",
};
const fields: Record<string, string> = {
  title: "Título",
  description: "Detalle",
  status: "Estado",
  assignedToId: "Responsable",
  reviewDate: "Fecha de revisión",
  costClp: "Costo registrado",
};
const money = (value: number) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0,
  }).format(value);
const day = (value: string | null) =>
  value ? value.slice(0, 10).split("-").reverse().join("/") : "Sin fecha";
const instant = (value: string) =>
  new Intl.DateTimeFormat("es-CL", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Santiago",
  }).format(new Date(value));

function History({
  base,
  id,
  staff,
}: {
  base: string;
  id: string;
  staff: Person[];
}) {
  const [pages, setPages] = useState<string[]>([]),
    cursor = pages.at(-1);
  const r = useOperation<{ rows: HistoryEntry[]; nextCursor: string | null }>(
    `${base}/${id}/history${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
  );
  const value = (field: string, v: string | number | null) => {
    if (v === null || v === "") return "Sin definir";
    if (field === "status") return labels[v as Status] ?? String(v);
    if (field === "costClp") return money(Number(v));
    if (field === "reviewDate") return day(String(v));
    if (field === "assignedToId")
      return staff.find((s) => s.id === v)?.name ?? "Integrante anterior";
    return String(v);
  };
  return (
    <section className="stack" aria-label="Historial de mantenimiento">
      <h3>Historial de la incidencia</h3>
      <OperationStatus r={r} />
      {r.data?.rows.map((entry) => (
        <article className="card stack" key={entry.id}>
          <p>
            <strong>{entry.actorName}</strong> · {instant(entry.createdAt)}
          </p>
          <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {entry.note}
          </p>
          {Object.entries(entry.changes).map(([field, change]) => (
            <p key={field} style={{ overflowWrap: "anywhere" }}>
              <strong>{fields[field] ?? field}:</strong>{" "}
              {value(field, change.from)} → {value(field, change.to)}
            </p>
          ))}
        </article>
      ))}
      {r.data?.rows.length === 0 ? (
        <p>No hay movimientos en esta incidencia.</p>
      ) : null}
      <div className="actionBar">
        {pages.length > 0 ? (
          <button
            type="button"
            className="button"
            onClick={() => setPages((p) => p.slice(0, -1))}
          >
            Más recientes
          </button>
        ) : null}
        {r.data?.nextCursor ? (
          <button
            type="button"
            className="button"
            onClick={() => setPages((p) => [...p, r.data!.nextCursor!])}
          >
            Más antiguos
          </button>
        ) : null}
      </div>
    </section>
  );
}

function MaintenanceWorkspace({ dojoId }: { dojoId: string }) {
  const base = `/dojos/${dojoId}/management/maintenance`;
  const [filter, setFilter] = useState("ACTIVE"),
    [pages, setPages] = useState<string[]>([]);
  const [editing, setEditing] = useState<Maintenance | "new" | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [formOptions, setFormOptions] = useState<
    Pick<Board, "items" | "staff">
  >({ items: [], staff: [] });
  const title = useRef<HTMLInputElement>(null);
  const cursor = pages.at(-1);
  const r = useOperation<Board>(
    `${base}?status=${filter}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
  );
  const open = (row: Maintenance | "new") => {
    flushSync(() => {
      setFormOptions({
        items: r.data?.items ?? [],
        staff: r.data?.staff ?? [],
      });
      setEditing(row);
      setHistoryId(null);
    });
    title.current?.focus();
    title.current?.scrollIntoView({ block: "center", behavior: "instant" });
  };
  const row = editing && editing !== "new" ? editing : null;
  const disabled = !r.online || r.busy || !r.data;
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editing || disabled) return;
    const values = Object.fromEntries(
      new FormData(event.currentTarget).entries(),
    );
    const costClp = Number(values.costClp);
    if (!Number.isInteger(costClp) || costClp < 0 || costClp > 2000000000) {
      r.setError("Ingresa un costo entero en pesos, entre 0 y 2.000.000.000.");
      return;
    }
    const common = {
      title: String(values.title).trim(),
      description: String(values.description).trim(),
      costClp,
      assignedToId: values.assignedToId || null,
      reviewDate: values.reviewDate || null,
    };
    const ok = row
      ? await r.act(
          `${base}/${row.id}`,
          {
            ...common,
            status: values.status,
            note: String(values.note).trim(),
            expectedUpdatedAt: row.updatedAt,
          },
          "put",
        )
      : await r.act(base, { ...common, itemId: values.itemId });
    if (ok) {
      setEditing(null);
      setHistoryId(null);
    }
  };
  return (
    <section
      className="card stack"
      aria-labelledby="equipment-maintenance-heading"
      style={{ minWidth: 0 }}
    >
      <h2 id="equipment-maintenance-heading">Mantenimiento del equipamiento</h2>
      <p>
        Registra averías, reparaciones y revisiones de los artículos del
        inventario. Cada cambio conserva su autor y fecha.
      </p>
      <p>
        Este registro no cambia las cantidades disponibles ni genera gastos en
        caja. Si retiras unidades de uso o pagas una reparación, registra
        también el ajuste en Inventario y el gasto en Caja, según corresponda.
        Las fechas y alertas de mantenimiento del inventario se configuran por
        separado.
      </p>
      <OperationStatus r={r} />
      <div className="actionBar">
        <button
          type="button"
          className="button"
          disabled={disabled || !r.data?.items.length}
          onClick={() => open("new")}
        >
          Registrar incidencia
        </button>
        <button
          type="button"
          className="button"
          disabled={!r.online || r.busy}
          onClick={r.refresh}
        >
          Actualizar lista
        </button>
      </div>
      {r.data && !r.data.items.length ? (
        <p>Primero agrega un artículo activo en Inventario.</p>
      ) : null}
      {editing ? (
        <form className="card stack" key={row?.id ?? "new"} onSubmit={save}>
          <h3>{row ? "Actualizar incidencia" : "Nueva incidencia"}</h3>
          <fieldset
            disabled={disabled}
            style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
          >
            <div className="formGrid">
              {row ? (
                <p>
                  <strong>Artículo:</strong> {row.item.name}
                  {row.item.archivedAt ? " · Archivado" : ""}
                </p>
              ) : (
                <label className="fieldLabel">
                  Artículo
                  <select
                    className="input"
                    name="itemId"
                    required
                    defaultValue=""
                  >
                    <option value="" disabled>
                      Selecciona un artículo
                    </option>
                    {formOptions.items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} · {item.category}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="fieldLabel">
                Título de la incidencia
                <input
                  ref={title}
                  className="input"
                  name="title"
                  minLength={3}
                  maxLength={120}
                  defaultValue={row?.title ?? ""}
                  required
                />
              </label>
              <label className="fieldLabel">
                Detalle
                <textarea
                  className="input"
                  name="description"
                  rows={3}
                  minLength={3}
                  maxLength={2000}
                  defaultValue={row?.description ?? ""}
                  required
                />
              </label>
              <label className="fieldLabel">
                Responsable
                <select
                  className="input"
                  name="assignedToId"
                  defaultValue={row?.assignedToId ?? ""}
                >
                  <option value="">Sin asignar</option>
                  {row?.assignedToId &&
                  !formOptions.staff.some((s) => s.id === row.assignedToId) ? (
                    <option value={row.assignedToId} disabled>
                      Responsable anterior: elige otro o deja sin asignar
                    </option>
                  ) : null}
                  {formOptions.staff.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fieldLabel">
                Fecha de revisión (opcional)
                <input
                  className="input"
                  name="reviewDate"
                  type="date"
                  min="2000-01-01"
                  max="2099-12-31"
                  defaultValue={row?.reviewDate?.slice(0, 10) ?? ""}
                />
              </label>
              <label className="fieldLabel">
                Costo total registrado (CLP)
                <input
                  className="input"
                  name="costClp"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={2000000000}
                  step={1}
                  defaultValue={row?.costClp ?? 0}
                  required
                />
                <span>
                  Usa 0 si todavía no hay un costo. Es el total de esta
                  incidencia; no se suma a registros anteriores.
                </span>
              </label>
              {row ? (
                <>
                  <label className="fieldLabel">
                    Estado
                    <select
                      className="input"
                      name="status"
                      defaultValue={row.status}
                    >
                      {(Object.entries(labels) as [Status, string][])
                        .filter(
                          ([status]) =>
                            !["RESOLVED", "CANCELLED"].includes(row.status) ||
                            status === row.status ||
                            status === "OPEN",
                        )
                        .map(([status, label]) => (
                          <option key={status} value={status}>
                            {label}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="fieldLabel">
                    Acción realizada o motivo del cambio
                    <textarea
                      className="input"
                      name="note"
                      rows={2}
                      minLength={3}
                      maxLength={1000}
                      required
                    />
                  </label>
                </>
              ) : null}
            </div>
          </fieldset>
          <div className="actionBar">
            <button className="button primary" disabled={disabled}>
              {r.busy
                ? "Guardando…"
                : row
                  ? "Guardar seguimiento"
                  : "Crear incidencia"}
            </button>
            <button
              type="button"
              className="button"
              disabled={r.busy}
              onClick={() => setEditing(null)}
            >
              Cancelar
            </button>
          </div>
          {row ? (
            <p>
              Si otra persona hizo cambios, cancela la edición, actualiza la
              lista y vuelve a abrir la incidencia.
            </p>
          ) : null}
        </form>
      ) : null}
      <label className="fieldLabel">
        Mostrar incidencias
        <select
          className="input"
          value={filter}
          disabled={r.busy}
          onChange={(event) => {
            setFilter(event.target.value);
            setPages([]);
            setEditing(null);
            setHistoryId(null);
          }}
        >
          <option value="ACTIVE">Pendientes y en reparación</option>
          <option value="ALL">Todos los estados</option>
          {Object.entries(labels).map(([status, label]) => (
            <option key={status} value={status}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {r.data?.rows.length === 0 ? (
        <p>No hay incidencias con este estado.</p>
      ) : null}
      <div className="stack">
        {r.data?.rows.map((item) => (
          <article
            className="card stack"
            key={item.id}
            style={{ minWidth: 0, overflowWrap: "anywhere" }}
          >
            <h3>{item.title}</h3>
            <p>
              <strong>{item.item.name}</strong>
              {item.item.archivedAt ? " · Artículo archivado" : ""} ·{" "}
              {labels[item.status]}
            </p>
            <p style={{ whiteSpace: "pre-wrap" }}>{item.description}</p>
            <p>
              Responsable:{" "}
              {r.data?.staff.find((s) => s.id === item.assignedToId)?.name ??
                (item.assignedToId
                  ? "Integrante anterior del equipo"
                  : "Sin asignar")}
            </p>
            <p>
              Revisión: {day(item.reviewDate)} · Costo registrado:{" "}
              <strong>{money(item.costClp)}</strong>
            </p>
            <p>Último cambio: {instant(item.updatedAt)}</p>
            <div className="actionBar">
              <button
                type="button"
                className="button"
                disabled={disabled}
                onClick={() => open(item)}
              >
                Actualizar incidencia
              </button>
              <button
                type="button"
                className="button"
                disabled={!r.online || r.busy}
                aria-expanded={historyId === item.id}
                onClick={() =>
                  setHistoryId(historyId === item.id ? null : item.id)
                }
              >
                {historyId === item.id ? "Ocultar historial" : "Ver historial"}
              </button>
            </div>
            {historyId === item.id ? (
              <History
                key={item.id}
                base={base}
                id={item.id}
                staff={r.data?.staff ?? []}
              />
            ) : null}
          </article>
        ))}
      </div>
      <div className="actionBar">
        {pages.length > 0 ? (
          <button
            type="button"
            className="button"
            disabled={r.busy || !r.online}
            onClick={() => {
              setPages((p) => p.slice(0, -1));
              setEditing(null);
              setHistoryId(null);
            }}
          >
            Página anterior
          </button>
        ) : null}
        {r.data?.nextCursor ? (
          <button
            type="button"
            className="button"
            disabled={r.busy || !r.online}
            onClick={() => {
              setPages((p) => [...p, r.data!.nextCursor!]);
              setEditing(null);
              setHistoryId(null);
            }}
          >
            Página siguiente
          </button>
        ) : null}
      </div>
    </section>
  );
}

export function EquipmentMaintenance({ dojoId }: { dojoId: string }) {
  return <MaintenanceWorkspace key={dojoId} dojoId={dojoId} />;
}
