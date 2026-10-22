import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/axios";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { familyError } from "../services/family-operations.service";
import { todayInChile } from "../utils/eventFormat";
import { weekdayLabel } from "../platform/schedule";
const money = (n: number) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0,
  }).format(n);
const date = (s?: string | null) =>
  s ? s.slice(0, 10).split("-").reverse().join("/") : "Sin fecha";
const formValues = (e: FormEvent<HTMLFormElement>) =>
  Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<
    string,
    string
  >;
export function useOperation<T>(url: string, revision = 0) {
  const online = useNetworkStatus(),
    [data, setData] = useState<T | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    setData(null);
    setError("");
    if (online)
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
  }, [url, online, version, revision]);
  const refresh = () => setVersion((v) => v + 1);
  const act = async (path: string, body: unknown = {}, method = "post") => {
    if (!online || busy) return false;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.request({ url: path, data: body, method });
      refresh();
      setNotice("Guardado correctamente.");
      return true;
    } catch (e) {
      setError(familyError(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { data, error, notice, busy, online, act, refresh, setError };
}
export function OperationStatus({
  r,
}: {
  r: {
    online: boolean;
    error: string;
    notice: string;
    refresh: () => void;
    data?: unknown;
  };
}) {
  return (
    <>
      {r.online && !r.error && r.data === null ? (
        <p role="status">Cargando información…</p>
      ) : null}
      {!r.online ? (
        <p role="status">
          Necesitas conexión para consultar y guardar estos cambios.
        </p>
      ) : null}
      {r.error ? (
        <p className="alert error" role="alert">
          {r.error}{" "}
          <button type="button" className="button" onClick={r.refresh}>
            Actualizar
          </button>
        </p>
      ) : null}
      {r.notice ? <p role="status">{r.notice}</p> : null}
    </>
  );
}
export function BudgetProjection({
  dojoId,
  month,
  onCopied,
  canCopy,
  revision,
}: {
  dojoId: string;
  month: string;
  onCopied: () => void;
  canCopy: boolean;
  revision: number;
}) {
  const base = `/dojos/${dojoId}/management/budgets`,
    r = useOperation<{
      rows: {
        month: string;
        income: number;
        expense: number;
        balance: number;
        configured: number;
        pending: number;
      }[];
    }>(`${base}/forecast?month=${month}`, revision);
  const previous = new Date(`${month}-01T12:00:00Z`);
  previous.setUTCMonth(previous.getUTCMonth() - 1);
  return (
    <section className="card stack">
      <h2>Planifica los próximos meses</h2>
      <p>
        Estimación de seis meses según las categorías presupuestadas y los
        movimientos de caja existentes. Los importes pendientes pueden cambiar.
        No representa dinero disponible en el banco.
      </p>
      <OperationStatus r={r} />
      {canCopy ? (
        <form
          className="formGrid"
          key={month}
          onSubmit={async (e) => {
            e.preventDefault();
            const v = formValues(e);
            if (
              await r.act(`${base}/copy`, {
                sourceMonth: v.sourceMonth,
                targetMonth: month,
              })
            ) {
              onCopied();
            }
          }}
        >
          <label className="fieldLabel">
            Copiar categorías desde
            <input
              className="input"
              type="month"
              name="sourceMonth"
              min="2000-01"
              max="2099-12"
              defaultValue={previous.toISOString().slice(0, 7)}
              required
            />
          </label>
          <p>
            Destino: {month}. Solo se agregan categorías que aún no existen; se
            conservan los montos actuales y no se copian cobros ni pagos.
          </p>
          <button className="button" disabled={!r.online || r.busy}>
            Copiar presupuesto
          </button>
        </form>
      ) : null}
      <div className="stack">
        {r.data?.rows.map((m) => (
          <article className="card" key={m.month}>
            <strong>
              {m.month}
              {!m.configured ? " · Sin presupuesto definido" : ""}
            </strong>
            <p>
              Ingresos previstos: {money(m.income)} · Gastos previstos:{" "}
              {money(m.expense)}
            </p>
            <p>
              Resultado estimado: <strong>{money(m.balance)}</strong>
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
type Branch = {
  id: string;
  name: string;
  students: number;
  present: number;
  recorded: number;
  attendance: number | null;
  income: number;
  expense: number;
  balance: number;
  pendingIncome: number;
  pendingExpense: number;
};
export function BranchComparison() {
  const [month, setMonth] = useState(todayInChile().slice(0, 7)),
    r = useOperation<{
      rows: Branch[];
      uniqueStudents: number;
      attendance: number | null;
    }>(`/management/branches?month=${month}`);
  return (
    <section className="stack">
      <h2>Comparación entre escuelas</h2>
      <p>
        Se muestran únicamente las escuelas donde eres profesor responsable. La
        matrícula es la actual; la asistencia y la caja corresponden al mes
        seleccionado. La asistencia usa alumnos actuales y clases registradas
        hasta ayer, sin ausencias justificadas. Cada escuela mantiene sus datos
        y permisos.
      </p>
      <label className="fieldLabel">
        Mes
        <input
          className="input"
          type="month"
          min="2000-01"
          max="2099-12"
          value={month}
          onChange={(e) => {
            if (e.target.value) setMonth(e.target.value);
          }}
        />
      </label>
      <OperationStatus r={r} />
      {r.data ? (
        <>
          <p>
            {r.data.uniqueStudents} alumnos distintos entre las escuelas ·
            Asistencia conjunta:{" "}
            {r.data.attendance === null
              ? "Sin registros"
              : `${r.data.attendance}%`}
          </p>
          {!r.data.rows.length ? (
            <p>No hay escuelas a tu cargo para comparar.</p>
          ) : (
            r.data.rows.map((b) => (
              <article className="card stack" key={b.id}>
                <h3>{b.name}</h3>
                <p>
                  {b.students} alumnos actuales · Asistencia:{" "}
                  {b.attendance === null
                    ? "Sin registros"
                    : `${b.attendance}% (${b.present}/${b.recorded})`}
                </p>
                <p>
                  Ingresos pagados: {money(b.income)} · Gastos pagados:{" "}
                  {money(b.expense)} · Resultado: {money(b.balance)}
                </p>
                <p>
                  Pendientes: {money(b.pendingIncome)} por cobrar y{" "}
                  {money(b.pendingExpense)} por pagar.
                </p>
                <Link to={`/dojos/${b.id}/gestion/presupuestos`}>
                  Ver presupuesto de esta escuela
                </Link>
              </article>
            ))
          )}
        </>
      ) : null}
    </section>
  );
}
type CareRecord = {
  status: string;
  ownerId: string | null;
  nextContactDate: string | null;
  actionNote: string;
  outcome: string | null;
  updatedAt: string;
};
type CareItem = {
  studentId: string;
  name: string;
  signals: string[];
  case: CareRecord | null;
  lastContact: { contactedAt: string; note: string | null } | null;
};
export function CareBoard({ dojoId }: { dojoId: string }) {
  const base = `/dojos/${dojoId}/management/care`,
    r = useOperation<{
      today: string;
      staff: { id: string; name: string }[];
      items: CareItem[];
    }>(base),
    [filter, setFilter] = useState("active");
  return (
    <section className="card stack">
      <h2>Acompañamiento de alumnos</h2>
      <p>
        Organiza contactos cuando un alumno necesita apoyo. Las señales se basan
        en registros de asistencia; confirma la situación con la familia antes
        de tomar decisiones.
      </p>
      <OperationStatus r={r} />
      <label className="fieldLabel">
        Mostrar
        <select
          className="input"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="active">Por atender</option>
          <option value="due">Revisión vencida o para hoy</option>
          <option value="resolved">Cerrados</option>
          <option value="all">Todos</option>
        </select>
      </label>
      {r.data
        ? (() => {
            const items = r.data.items.filter(
              (i) =>
                filter === "all" ||
                (filter === "resolved"
                  ? i.case?.status === "RESOLVED"
                  : filter === "due"
                    ? i.case?.status !== "RESOLVED" &&
                      !!i.case?.nextContactDate &&
                      i.case.nextContactDate.slice(0, 10) <= r.data!.today
                    : i.case?.status !== "RESOLVED"),
            );
            return items.length ? (
              items.map((i) => (
                <details className="card" key={i.studentId}>
                  <summary>
                    {i.name} ·{" "}
                    {i.case?.status === "RESOLVED"
                      ? "Cerrado"
                      : i.case?.nextContactDate
                        ? `Revisar ${date(i.case.nextContactDate)}`
                        : "Sin plan de contacto"}
                  </summary>
                  <p>
                    {i.signals.join(" · ") ||
                      "Seguimiento registrado por el equipo"}
                  </p>
                  {i.lastContact ? (
                    <p>
                      Último contacto registrado:{" "}
                      {date(i.lastContact.contactedAt)} · {i.lastContact.note}
                    </p>
                  ) : (
                    <p>Sin contactos registrados.</p>
                  )}
                  <CareForm
                    key={i.case?.updatedAt ?? "new"}
                    item={i}
                    staff={r.data!.staff}
                    busy={r.busy || !r.online}
                    save={(b) => r.act(`${base}/${i.studentId}`, b, "put")}
                  />
                  <ContactHistory url={`${base}/${i.studentId}/history`} />
                </details>
              ))
            ) : (
              <p>No hay casos en esta vista.</p>
            );
          })()
        : null}
    </section>
  );
}
function CareForm({
  item,
  staff,
  busy,
  save,
}: {
  item: CareItem;
  staff: { id: string; name: string }[];
  busy: boolean;
  save: (b: unknown) => Promise<boolean>;
}) {
  const [status, setStatus] = useState(item.case?.status ?? "OPEN");
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        const v = formValues(e);
        await save({
          ...v,
          status,
          ownerId: v.ownerId || null,
          nextContactDate: status === "RESOLVED" ? null : v.nextContactDate,
          outcome: status === "RESOLVED" ? v.outcome : null,
          expectedUpdatedAt: item.case?.updatedAt,
        });
      }}
    >
      <label className="fieldLabel">
        Estado
        <select
          className="input"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="OPEN">Por contactar</option>
          <option value="WATCHING">En acompañamiento</option>
          <option value="RESOLVED">Cerrar seguimiento</option>
        </select>
      </label>
      <label className="fieldLabel">
        Responsable
        <select
          className="input"
          name="ownerId"
          defaultValue={item.case?.ownerId ?? ""}
        >
          <option value="">Sin asignar</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      {status === "RESOLVED" ? (
        <label className="fieldLabel">
          Resultado
          <select
            className="input"
            name="outcome"
            defaultValue={item.case?.outcome ?? "RETURNED"}
          >
            <option value="RETURNED">Retomó las clases</option>
            <option value="PAUSED">Pausa acordada</option>
            <option value="LEFT">La familia informó su retiro</option>
            <option value="OTHER">Otro resultado</option>
          </select>
        </label>
      ) : (
        <label className="fieldLabel">
          Próxima revisión
          <input
            className="input"
            type="date"
            min={todayInChile()}
            name="nextContactDate"
            defaultValue={
              item.case?.nextContactDate?.slice(0, 10) ?? todayInChile()
            }
            required
          />
        </label>
      )}
      <label className="fieldLabel">
        Próxima acción o conclusión
        <textarea
          className="input"
          name="actionNote"
          defaultValue={item.case?.actionNote ?? ""}
          minLength={3}
          maxLength={1000}
          required
        />
      </label>
      <label className="fieldLabel">
        Registrar un contacto realizado (opcional)
        <textarea
          className="input"
          name="contactNote"
          maxLength={500}
          placeholder="Qué se conversó y qué se acordó"
        />
      </label>
      <p>Cerrar el seguimiento no cambia la matrícula ni envía mensajes.</p>
      <button className="button" disabled={busy}>
        Guardar seguimiento
      </button>
    </form>
  );
}
function ContactHistory({ url }: { url: string }) {
  const [open, setOpen] = useState(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Historial de contactos</summary>
      {open ? <HistoryContent url={url} /> : null}
    </details>
  );
}
function HistoryContent({ url }: { url: string }) {
  const r = useOperation<
    {
      id: string;
      contactedAt: string;
      note: string | null;
      contactedBy: { name: string } | null;
    }[]
  >(url);
  return (
    <div>
      <OperationStatus r={r} />
      {r.data?.length ? (
        r.data.map((i) => (
          <p key={i.id}>
            {date(i.contactedAt)} · {i.contactedBy?.name ?? "Equipo docente"} ·{" "}
            {i.note ?? "Contacto registrado"}
          </p>
        ))
      ) : r.data ? (
        <p>Sin contactos registrados.</p>
      ) : null}
    </div>
  );
}
type Slot = {
  id: string;
  name: string;
  weekday: number;
  startTime: string;
  assigned?: boolean;
};
type Change = {
  id: string;
  studentId: string;
  fromSlotId: string;
  toSlotId: string;
  reason: string;
  status: string;
  reviewNote: string | null;
  updatedAt: string;
  student?: { name: string };
};
const changeLabels: Record<string, string> = {
  PENDING: "Pendiente de revisión",
  APPROVED: "Aprobado",
  REJECTED: "No aprobado",
  CANCELLED: "Cancelado",
};
const slotLabel = (s: Slot) =>
  `${s.name} · ${weekdayLabel(s.weekday)} ${s.startTime}`;
export function GroupChangeCard({
  dojoId,
  studentId,
}: {
  dojoId: string;
  studentId: string;
}) {
  const base = `/student-operations/${dojoId}/${studentId}/group-changes`,
    r = useOperation<{
      slots: Slot[];
      requests: Change[];
      canRequest: boolean;
    }>(base),
    [open, setOpen] = useState(false);
  return (
    <section className="card stack">
      <h3>Cambiar de grupo</h3>
      <p>
        El apoderado o alumno adulto puede solicitar un cambio. La escuela
        revisará los cupos y confirmará la decisión. Tu grupo actual se mantiene
        hasta la aprobación.
      </p>
      <OperationStatus r={r} />
      {r.data ? (
        <>
          <button
            className="button"
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
          >
            {open
              ? "Ocultar solicitudes"
              : r.data.canRequest
                ? "Ver y solicitar cambio"
                : "Ver solicitudes"}
          </button>
          {open ? (
            <>
              {r.data.canRequest &&
              !r.data.requests.some((c) => c.status === "PENDING") &&
              r.data.slots.some((s) => s.assigned) &&
              r.data.slots.some((s) => !s.assigned) ? (
                <form
                  className="stack"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const v = formValues(e);
                    await r.act(base, v);
                  }}
                >
                  <label className="fieldLabel">
                    Grupo actual
                    <select className="input" name="fromSlotId" required>
                      <option value="">Selecciona</option>
                      {r.data.slots
                        .filter((s) => s.assigned)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {slotLabel(s)}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="fieldLabel">
                    Grupo solicitado
                    <select className="input" name="toSlotId" required>
                      <option value="">Selecciona</option>
                      {r.data.slots
                        .filter((s) => !s.assigned)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {slotLabel(s)}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="fieldLabel">
                    Motivo
                    <textarea
                      className="input"
                      name="reason"
                      required
                      minLength={3}
                      maxLength={500}
                    />
                  </label>
                  <button className="button" disabled={r.busy || !r.online}>
                    Enviar solicitud
                  </button>
                </form>
              ) : !r.data.canRequest ? (
                <p>Esta gestión corresponde al apoderado adulto.</p>
              ) : !r.data.requests.some((c) => c.status === "PENDING") ? (
                <p>
                  {r.data.slots.some((s) => s.assigned)
                    ? "No hay otro grupo disponible para solicitar un cambio. Consulta al profesor por las alternativas."
                    : "Todavía no tienes un grupo asignado. Pide al profesor que revise tu horario."}
                </p>
              ) : null}
              {!r.data.requests.length ? (
                <p>No hay solicitudes.</p>
              ) : (
                r.data.requests.map((c) => (
                  <article key={c.id}>
                    <strong>{changeLabels[c.status]}</strong>
                    <p>
                      {r.data!.slots.find((s) => s.id === c.fromSlotId)?.name ??
                        "Grupo anterior"}{" "}
                      →{" "}
                      {r.data!.slots.find((s) => s.id === c.toSlotId)?.name ??
                        "Grupo solicitado"}
                    </p>
                    <p>{c.reason}</p>
                    {c.reviewNote ? <p>Respuesta: {c.reviewNote}</p> : null}
                    {c.status === "PENDING" && r.data!.canRequest ? (
                      <button
                        className="button"
                        disabled={r.busy || !r.online}
                        onClick={() => void r.act(`${base}/${c.id}/cancel`)}
                      >
                        Cancelar solicitud
                      </button>
                    ) : null}
                  </article>
                ))
              )}
            </>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
export function GroupChangesInbox({ dojoId }: { dojoId: string }) {
  const base = `/dojos/${dojoId}/management/group-changes`,
    r = useOperation<{ requests: Change[]; slots: Slot[] }>(base),
    [all, setAll] = useState(false);
  return (
    <section className="card stack">
      <h2>Solicitudes de cambio de grupo</h2>
      <p>
        La aprobación aplica el cambio de inmediato y vuelve a comprobar la
        matrícula, la autorización familiar, las listas de espera y los cupos
        comprometidos. Los registros anteriores de asistencia se conservan.
      </p>
      <OperationStatus r={r} />
      <label>
        <input
          type="checkbox"
          checked={all}
          onChange={(e) => setAll(e.target.checked)}
        />{" "}
        Mostrar también las revisadas
      </label>
      {r.data
        ? (() => {
            const items = r.data.requests.filter(
              (c) => all || c.status === "PENDING",
            );
            return items.length ? (
              items.map((c) => (
                <details className="card" key={c.id}>
                  <summary>
                    {c.student?.name} · {changeLabels[c.status]}
                  </summary>
                  <p>
                    {r.data!.slots.find((s) => s.id === c.fromSlotId)?.name ??
                      "Grupo anterior"}{" "}
                    →{" "}
                    {r.data!.slots.find((s) => s.id === c.toSlotId)?.name ??
                      "Grupo solicitado"}
                  </p>
                  <p>{c.reason}</p>
                  {c.reviewNote ? <p>{c.reviewNote}</p> : null}
                  {c.status === "PENDING" ? (
                    <form
                      className="stack"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const v = formValues(e);
                        await r.act(`${base}/${c.id}/review`, {
                          ...v,
                          expectedUpdatedAt: c.updatedAt,
                        });
                      }}
                    >
                      <label className="fieldLabel">
                        Decisión
                        <select className="input" name="status">
                          <option value="APPROVED">Aprobar cambio</option>
                          <option value="REJECTED">No aprobar</option>
                        </select>
                      </label>
                      <label className="fieldLabel">
                        Respuesta a la familia
                        <textarea
                          className="input"
                          name="note"
                          required
                          minLength={3}
                          maxLength={500}
                        />
                      </label>
                      <button className="button" disabled={r.busy || !r.online}>
                        Confirmar decisión
                      </button>
                    </form>
                  ) : null}
                </details>
              ))
            ) : (
              <p>No hay solicitudes en esta vista.</p>
            );
          })()
        : null}
    </section>
  );
}
