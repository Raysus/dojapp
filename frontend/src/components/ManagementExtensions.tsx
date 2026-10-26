import { useSelectionReset } from '../hooks/useSelectionReset';
import { useCallback, useEffect, useState } from "react";
import { api } from "../api/axios";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { familyError } from "../services/family-operations.service";
import { todayInChile } from "../utils/eventFormat";
import { getDojoSchedule } from "../services/schedule.service";
function usePanel<T>(load: () => Promise<T>, key: string) {
  const online = useNetworkStatus(),
    [data, setData] = useState<T | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [version, setVersion] = useState(0);
  useSelectionReset([load, key, online, version], () => {
    setData(null);
    setError('');
  });
  useEffect(() => {
    let live = true;

    if (online)
      load()
        .then((v) => {
          if (live) setData(v);
        })
        .catch((e) => {
          if (live) setError(familyError(e));
        });
    return () => {
      live = false;
    };
  }, [load, key, online, version]);
  const act = async (path: string, body: unknown = {}, method = "post") => {
    if (busy || !online) return false;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.request({ url: path, data: body, method });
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
  return {
    data,
    busy: busy || !online,
    act,
    refresh: () => setVersion((v) => v + 1),
    status: (
      <>
        {!online ? (
          <p role="status">Necesitas conexión para consultar y guardar.</p>
        ) : null}
        {error ? (
          <p className="alert error" role="alert">
            {error}
          </p>
        ) : null}
        {notice ? <p role="status">{notice}</p> : null}
        {online && !data && !error ? <p role="status">Cargando…</p> : null}
      </>
    ),
  };
}
export type Requirement = {
  id: string;
  title: string;
  required: boolean;
  expiryRequired: boolean;
  forStudents: boolean;
};
const fields = (f: HTMLFormElement) =>
  Object.fromEntries(new FormData(f)) as Record<string, string>;
export function EnrollmentConfiguration({ dojoId }: { dojoId: string }) {
  const base = `/dojos/${dojoId}/management`,
    r = usePanel(useCallback(async () => {
      const [a, b, slots] = await Promise.all([
        api.get<Requirement[]>(`${base}/requirements`),
        api.get<Array<{ slotId: string }>>(`${base}/trial-offers`),
        getDojoSchedule(dojoId),
      ]);
      return { requirements: a.data, offers: b.data, slots };
    }, [base, dojoId]), base);
  return (
    <section className="stack">
      {r.status}
      <details className="card">
        <summary>Documentos solicitados por la escuela</summary>
        <p>
          Hasta cinco requisitos activos. Los obligatorios deben estar aceptados
          y vigentes antes de matricular. Los cambios se aplican a las
          solicitudes pendientes; conserva los requisitos que aún correspondan.
        </p>
        {r.data?.requirements.map((q) => (
          <article key={q.id}>
            <strong>{q.title}</strong>
            <p>
              {q.required ? "Obligatorio" : "Opcional"}
              {q.expiryRequired ? " · Requiere vencimiento" : ""}{q.forStudents ? " · También para alumnos matriculados" : ""}
            </p>
            <button
              className="button ghost"
              disabled={r.busy}
              onClick={() => {
                if (
                  window.confirm(
                    "¿Archivar este requisito? Dejará de exigirse a las solicitudes pendientes y de seguirse para los alumnos matriculados.",
                  )
                )
                  void r.act(`${base}/requirements/${q.id}/archive`);
              }}
            >
              Archivar requisito
            </button>
          </article>
        ))}
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = e.currentTarget,
              v = fields(f);
            if (
              await r.act(`${base}/requirements`, {
                title: v.title,
                required: v.required === "on",
                expiryRequired: v.expiryRequired === "on",
                forStudents: v.forStudents === "on",
              })
            )
              f.reset();
          }}
        >
          <label className="fieldLabel">
            Nombre del documento
            <input
              className="input"
              name="title"
              minLength={3}
              maxLength={100}
              required
            />
          </label>
          <label>
            <input type="checkbox" name="required" defaultChecked /> Obligatorio
            para matricular
          </label>
          <label>
            <input type="checkbox" name="expiryRequired" /> Solicitar fecha de
            vencimiento
          </label>
          <label><input type="checkbox" name="forStudents" /> Seguir la vigencia también después de matricular</label>
          <button
            className="button"
            disabled={r.busy || !r.data || r.data.requirements.length >= 5}
          >
            Agregar requisito
          </button>
        </form>
      </details>
      <details className="card">
        <summary>Clases de prueba que pueden reservar las familias</summary>
        <p>
          Elige los grupos adecuados para alumnos nuevos. Las familias consultan
          cupos y reservan desde el enlace de correo confirmado, hasta 60 días
          adelante. Quitar un grupo conserva sus reservas existentes.
        </p>
        {r.data ? (
          <form
            key={JSON.stringify(r.data.offers)}
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void r.act(
                `${base}/trial-offers`,
                { slotIds: f.getAll("slotId") },
                "put",
              );
            }}
          >
            {r.data.slots.map((s) => (
              <label key={s.id}>
                <input
                  type="checkbox"
                  name="slotId"
                  value={s.id}
                  defaultChecked={r.data!.offers.some((o) => o.slotId === s.id)}
                />
                {
                  [
                    "",
                    "Lunes",
                    "Martes",
                    "Miércoles",
                    "Jueves",
                    "Viernes",
                    "Sábado",
                    "Domingo",
                  ][s.weekday]
                }{" "}
                · {s.name} · {s.startTime}
              </label>
            ))}
            <button className="button" disabled={r.busy}>
              Guardar grupos disponibles
            </button>
          </form>
        ) : null}
      </details>
    </section>
  );
}
type TrialData = {
  slots: Array<{
    id: string;
    name: string;
    startTime: string;
    endTime: string | null;
    available: number | null;
  }>;
  reservation: {
    slotId: string;
    date: string;
    name: string;
    startTime: string | null;
    endTime: string | null;
    available: boolean;
  } | null;
};
export function FamilyTrialBooking({ token }: { token: string }) {
  const [date, setDate] = useState(todayInChile()),
    base = "/public/enrollments",
    r = usePanel(
      useCallback(async () =>
        (
          await api.post<TrialData>(`${base}/trial-availability`, {
            token,
            date,
          })
        ).data, [token, date]),
      `${token}:${date}`,
    );
  const max = new Date(
    new Date(`${todayInChile()}T00:00:00Z`).getTime() + 60 * 86400000,
  )
    .toISOString()
    .slice(0, 10);
  return (
    <details className="card stack">
      <summary>Reservar o cambiar mi clase de prueba</summary>
      <p>
        Elige un horario ofrecido por la escuela. El cupo se confirma al guardar
        la reserva; requiere las autorizaciones obligatorias vigentes.
      </p>
      {r.status}
      {r.data?.reservation ? (
        <p role="status">
          Reserva actual:{" "}
          {r.data.reservation.date.split("-").reverse().join("/")} ·{" "}
          {r.data.reservation.name} ·{" "}
          {r.data.reservation.startTime ?? "Consulta a la escuela"}
          {r.data.reservation.endTime ? `–${r.data.reservation.endTime}` : ""}.
          {r.data.reservation.available
            ? " Puedes cambiarla o cancelarla."
            : " La sesión terminó, cambió o está suspendida. Coordina otra reserva."}
        </p>
      ) : null}
      <label className="fieldLabel">
        Fecha
        <input
          className="input"
          type="date"
          min={todayInChile()}
          max={max}
          value={date}
          onChange={(e) => {
            if (e.target.value) setDate(e.target.value);
          }}
        />
      </label>
      <button className="button ghost" disabled={r.busy} onClick={r.refresh}>
        Actualizar cupos
      </button>
      {r.data?.slots.length === 0 ? (
        <p>
          No hay grupos ofrecidos para esta fecha. Elige otro día o consulta a
          la escuela.
        </p>
      ) : null}
      {r.data?.slots.length ? (
        <form
          key={`${date}:${JSON.stringify(r.data.slots)}`}
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void r.act(`${base}/trial`, {
              token,
              date,
              slotId: fields(e.currentTarget).slotId,
            });
          }}
        >
          <label className="fieldLabel">
            Clase
            <select className="input" name="slotId" required>
              <option value="">Elige un horario</option>
              {r.data.slots.map((s) => (
                <option key={s.id} value={s.id} disabled={s.available === 0}>
                  {s.name} · {s.startTime}
                  {s.endTime ? `–${s.endTime}` : ""} ·{" "}
                  {s.available === null
                    ? "Cupos disponibles"
                    : `${s.available} cupos`}
                </option>
              ))}
            </select>
          </label>
          <button className="button" disabled={r.busy}>
            Confirmar reserva
          </button>
        </form>
      ) : null}
      {r.data?.reservation ? (
        <button
          className="button ghost"
          disabled={r.busy}
          onClick={() => {
            if (
              window.confirm(
                "¿Cancelar tu reserva de prueba? Se liberará el cupo.",
              )
            )
              void r.act(`${base}/trial/cancel`, { token });
          }}
        >
          Cancelar reserva
        </button>
      ) : null}
    </details>
  );
}
export function InventoryAlerts({
  dojoId,
  onSelect,
}: {
  dojoId: string;
  onSelect: (id: string) => void;
}) {
  const base = `/dojos/${dojoId}/management`,
    r = usePanel(
      useCallback(async () =>
        (
          await api.get<{
            total: number;
            enabled: boolean;
            items: Array<{
              itemId: string;
              name: string;
              kind: string;
              message: string;
            }>;
          }>(`${base}/inventory-alerts`)
        ).data, [base]),
      base,
    );
  return (
    <section className="card stack">
      <h2>Alertas del material</h2>
      {r.status}
      {r.data ? (
        <>
          <p>
            {r.data.total
              ? `${r.data.total} alertas por revisar`
              : "Sin alertas de inventario."}
          </p>
          <p className="muted">
            Se revisan préstamos atrasados, unidades por debajo del mínimo y
            mantenimientos próximos (siete días) o atrasados.
          </p>
          <button
            className="button secondary"
            disabled={r.busy}
            onClick={() =>
              void r.act(
                `${base}/inventory-alerts/preference`,
                { enabled: !r.data!.enabled },
                "put",
              )
            }
          >
            {r.data.enabled ? "Desactivar" : "Activar"} mi resumen diario por
            notificación
          </button>
          <p className="muted">
            Un resumen entre las 09:00 y las 10:00 de Chile cuando haya alertas.
            Requiere un dispositivo con notificaciones habilitadas desde tu
            cuenta. Las alertas en pantalla están siempre disponibles.
          </p>
          {r.data.items.map((a) => (
            <article key={`${a.itemId}:${a.kind}`}>
              <strong>{a.name}</strong>
              <p>{a.message}</p>
              <button
                className="button ghost"
                onClick={() => onSelect(a.itemId)}
              >
                Revisar artículo
              </button>
            </article>
          ))}
          {r.data.total > 100 ? (
            <p>
              Mostrando las primeras 100 alertas. Revisa el inventario completo.
            </p>
          ) : null}
        </>
      ) : null}
      <button className="button ghost" disabled={r.busy} onClick={r.refresh}>
        Actualizar alertas
      </button>
    </section>
  );
}
type Template = {
  id: string;
  title: string;
  audience: string;
  objective: string;
  weeks: Array<{ focus: string; planId?: string }>;
};
export function SaveCycleTemplate({
  dojoId,
  cycleId,
  title,
  onSaved,
}: {
  dojoId: string;
  cycleId: string;
  title: string;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [done, setDone] = useState(false),
    online = useNetworkStatus();
  return (
    <details>
      <summary>Guardar como plantilla</summary>
      <p>
        Guarda el objetivo, los focos semanales y sus planes. Las fechas, notas
        y sesiones realizadas quedan en el ciclo original.
      </p>
      {error ? <p role="alert">{error}</p> : null}
      {done ? <p role="status">Plantilla guardada.</p> : null}
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !online) return;
          setBusy(true);
          setError("");
          try {
            await api.post(
              `/dojos/${dojoId}/management/cycles/${cycleId}/template`,
              fields(e.currentTarget),
            );
            setDone(true);
            onSaved();
          } catch (err) {
            setError(familyError(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="fieldLabel">
          Nombre
          <input
            className="input"
            name="title"
            defaultValue={title}
            required
            minLength={3}
            maxLength={120}
          />
        </label>
        <label className="fieldLabel">
          Edad, grado u objetivo de referencia
          <input
            className="input"
            name="audience"
            maxLength={100}
            placeholder="Ej.: Infantil · 8.º a 6.º kyu"
          />
        </label>
        <button className="button secondary" disabled={busy || !online}>
          Guardar plantilla
        </button>
      </form>
    </details>
  );
}
export function CycleTemplateLibrary({
  dojoId,
  version,
  onCreated,
}: {
  dojoId: string;
  version: number;
  onCreated: () => void;
}) {
  const base = `/dojos/${dojoId}/management`,
    r = usePanel(useCallback(async () => {
      const [t, slots] = await Promise.all([
        api.get<Template[]>(`${base}/cycle-templates`),
        getDojoSchedule(dojoId),
      ]);
      return { templates: t.data, slots };
    }, [base, dojoId]), `${base}:${version}`),
    [search, setSearch] = useState("");
  return (
    <details className="card">
      <summary>Plantillas de entrenamiento</summary>
      <p>
        Reutiliza un ciclo para un nuevo grupo o fecha. Guarda tus primeras
        plantillas desde un ciclo existente.
      </p>
      {r.status}
      <label className="fieldLabel">
        Buscar por nombre, edad, grado u objetivo
        <input
          className="input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      {r.data?.templates.length === 0 ? <p>Aún no hay plantillas.</p> : null}
      {r.data?.templates
        .filter((t) =>
          `${t.title} ${t.audience} ${t.objective}`
            .toLocaleLowerCase("es")
            .includes(search.toLocaleLowerCase("es")),
        )
        .map((t) => (
          <details key={t.id}>
            <summary>
              {t.title} · {t.weeks.length} semanas
              {t.audience ? ` · ${t.audience}` : ""}
            </summary>
            <p>{t.objective}</p>
            <ol>
              {t.weeks.map((w, i) => (
                <li key={i}>{w.focus}</li>
              ))}
            </ol>
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const v = fields(e.currentTarget);
                if (
                  await r.act(`${base}/cycles`, {
                    title: v.title,
                    objective: v.objective,
                    startDate: v.startDate,
                    slotId: v.slotId,
                    weeks: t.weeks,
                  })
                )
                  onCreated();
              }}
            >
              <label className="fieldLabel">
                Nombre del nuevo ciclo
                <input
                  className="input"
                  name="title"
                  defaultValue={t.title}
                  minLength={3}
                  maxLength={120}
                  required
                />
              </label>
              <label className="fieldLabel">
                Objetivo para este grupo
                <textarea
                  className="input"
                  name="objective"
                  defaultValue={t.objective}
                  minLength={5}
                  maxLength={1500}
                  required
                />
              </label>
              <label className="fieldLabel">
                Grupo
                <select className="input" name="slotId" required>
                  <option value="">Elige una clase</option>
                  {r.data!.slots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {
                        [
                          "",
                          "Lunes",
                          "Martes",
                          "Miércoles",
                          "Jueves",
                          "Viernes",
                          "Sábado",
                          "Domingo",
                        ][s.weekday]
                      }{" "}
                      · {s.name} · {s.startTime}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fieldLabel">
                Primera sesión
                <input
                  className="input"
                  type="date"
                  name="startDate"
                  min={todayInChile()}
                  required
                />
              </label>
              <button className="button" disabled={r.busy}>
                Crear ciclo desde plantilla
              </button>
            </form>
            <button
              className="button ghost"
              disabled={r.busy}
              onClick={() => {
                if (
                  window.confirm(
                    "¿Archivar esta plantilla? Los ciclos ya creados se conservarán.",
                  )
                )
                  void r.act(`${base}/cycle-templates/${t.id}/archive`);
              }}
            >
              Archivar plantilla
            </button>
          </details>
        ))}
    </details>
  );
}
