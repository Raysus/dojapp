import { useSelectionReset } from '../hooks/useSelectionReset';
import { useAsyncResource } from '../hooks/useAsyncResource';
import {BudgetProjection,BranchComparison,GroupChangesInbox} from '../components/ContinuityTools';
import {StudentDocumentsManager} from '../components/StudentDocuments';
import { EquipmentMaintenance } from '../components/EquipmentMaintenance';
import { SurveyManager } from '../components/FamilySurveys';
import {CycleTemplateLibrary,SaveCycleTemplate,InventoryAlerts} from '../components/ManagementExtensions';
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api/axios";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { familyError } from "../services/family-operations.service";
import {
  getStudentsByDojo,
  type DojoStudentListItem,
} from "../services/students.service";
import { listLessonPlans } from "../services/lessonPlans.service";
import { getDojoSchedule, type ClassSlot } from "../services/schedule.service";
import PageHeader from "../components/ui/PageHeader";
import { getSchoolTools, SCHOOL_TOOL_GROUPS, schoolToolsPath } from "../platform/schoolTools";
import { getMyDojos } from "../services/dojos.service";
import { todayInChile } from "../utils/eventFormat";
import '../styles/school-navigation.css';
const money = (n: number) =>
  new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0,
  }).format(n);
const day = (s: string) => s.slice(0, 10).split("-").reverse().join("/");
const values = (form: HTMLFormElement) =>
  Object.fromEntries(new FormData(form).entries()) as Record<string, string>;
function useData<T>(url: string) {
  const online = useNetworkStatus(),
    [data, setData] = useState<T | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [version, setVersion] = useState(0),
    [notice, setNotice] = useState("");
  useSelectionReset([url, version, online], () => {
    setData(null);
    setError('');
  });
  useEffect(() => {
    let live = true;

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
  }, [url, version, online]);
  const act = async (
    path: string,
    body: unknown = {},
    method = "post",
    message = "Guardado correctamente.",
  ) => {
    if (busy || !online) return null;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await api.request({ url: path, method, data: body });
      setVersion((n) => n + 1);
      setNotice(message);
      return r.data as Record<string, unknown>;
    } catch (e) {
      setError(familyError(e));
      return null;
    } finally {
      setBusy(false);
    }
  };
  return {
    data,
    busy: busy || !online,
    act,
    version,
    refresh: () => setVersion((n) => n + 1),
    status: (
      <>
        {!online ? (
          <p role="status">
            Necesitas conexión para consultar la información vigente y guardar
            cambios.
          </p>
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
type Session = {
  id: string;
  date: string;
  focus: string;
  className: string;
  planName: string | null;
  planId: string | null;
  completedAt: string | null;
  note: string;
  updatedAt: string;
};
type Cycle = {
  id: string;
  title: string;
  objective: string;
  startDate: string;
  endDate: string;
  archivedAt: string | null;
  sessions: Session[];
};
function Cycles({ dojoId }: { dojoId: string }) {
  const base = `/dojos/${dojoId}/management`,
    r = useData<Cycle[]>(`${base}/cycles`),
    [slots, setSlots] = useState<ClassSlot[]>([]),
    [plans, setPlans] = useState<Array<{ id: string; title: string }>>([]),
    [templateVersion,setTemplateVersion] = useState(0),
    [weeks, setWeeks] = useState(4),
    [setupError, setSetupError] = useState("");
  useEffect(() => {
    let live = true;
    Promise.all([getDojoSchedule(dojoId), listLessonPlans(dojoId)])
      .then(([s, p]) => {
        if (live) {
          setSlots(s);
          setPlans(p);
        }
      })
      .catch((e) => {
        if (live) setSetupError(familyError(e));
      });
    return () => {
      live = false;
    };
  }, [dojoId]);
  return (
    <>
      <p>
        Organiza hasta 26 semanas para un grupo. Define el objetivo del ciclo,
        el trabajo de cada semana y un plan de clase opcional.
      </p>
      {r.status}
      {setupError ? <p role="alert">{setupError}</p> : null}
      <CycleTemplateLibrary dojoId={dojoId} version={templateVersion} onCreated={r.refresh}/>
      <details className="card">
        <summary>Crear un ciclo</summary>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              v = values(form);
            const result = await r.act(`${base}/cycles`, {
              title: v.title,
              objective: v.objective,
              startDate: v.startDate,
              slotId: v.slotId,
              weeks: Array.from({ length: weeks }, (_, i) => ({
                focus: v[`focus${i}`],
                ...(v[`plan${i}`] ? { planId: v[`plan${i}`] } : {}),
              })),
            });
            if (result) form.reset();
          }}
        >
          <label className="fieldLabel">
            Nombre del ciclo
            <input
              className="input"
              name="title"
              minLength={3}
              maxLength={120}
              required
            />
          </label>
          <label className="fieldLabel">
            Objetivo al terminar
            <textarea
              className="input"
              name="objective"
              minLength={5}
              maxLength={1500}
              required
            />
          </label>
          <label className="fieldLabel">
            Grupo
            <select className="input" name="slotId" required>
              <option value="">Elige una clase semanal</option>
              {slots.map((s) => (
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
          <label className="fieldLabel">
            Semanas
            <input
              className="input"
              type="number"
              min={1}
              max={26}
              value={weeks}
              onChange={(e) =>
                setWeeks(Math.min(26, Math.max(1, Number(e.target.value) || 1)))
              }
            />
          </label>
          {Array.from({ length: weeks }, (_, i) => (
            <fieldset key={i}>
              <legend>Semana {i + 1}</legend>
              <label className="fieldLabel">
                Trabajo de la semana
                <textarea
                  className="input"
                  name={`focus${i}`}
                  minLength={3}
                  maxLength={500}
                  required
                />
              </label>
              <label className="fieldLabel">
                Plan de clase (opcional)
                <select className="input" name={`plan${i}`}>
                  <option value="">Sin plan asignado</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
            </fieldset>
          ))}
          <button className="button" disabled={r.busy || !slots.length}>
            Guardar ciclo
          </button>
          <Link to={`/dojos/${dojoId}/planes-de-clase`}>
            Administrar planes de clase
          </Link>
        </form>
      </details>
      <button
        type="button"
        className="button ghost"
        disabled={r.busy}
        onClick={r.refresh}
      >
        Actualizar ciclos
      </button>
      {r.data?.length === 0 ? (
        <p>No hay ciclos registrados.</p>
      ) : (
        r.data?.map((c) => (
          <section className="card stack" key={c.id}>
            <h2>
              {c.title}
              {c.archivedAt ? " · Archivado" : ""}
            </h2>
            <p>
              {day(c.startDate)} – {day(c.endDate)}
            </p>
            <p style={{ whiteSpace: "pre-wrap" }}>{c.objective}</p>
            <SaveCycleTemplate dojoId={dojoId} cycleId={c.id} title={c.title} onSaved={()=>setTemplateVersion(v=>v+1)}/>

            <p>
              {c.sessions.filter((s) => s.completedAt).length} de{" "}
              {c.sessions.length} sesiones marcadas como realizadas.
            </p>
            {!c.archivedAt ? (
              <div className="actionBar">
                <button
                  className="button secondary"
                  disabled={r.busy}
                  onClick={async () => {
                    if (
                      window.confirm(
                        "¿Aplicar los planes del ciclo a las próximas clases? Las sesiones suspendidas se omiten. Si hay otro plan ya asignado, no se aplica ningún cambio.",
                      )
                    ) {
                      const result = await r.act(
                        `${base}/cycles/${c.id}/apply`,
                        {},
                        "post",
                        "Aplicación finalizada.",
                      );
                      if (result)
                        window.alert(
                          `${result.applied} planes añadidos; ${result.skipped} sesiones sin plan, pasadas o no disponibles omitidas.`,
                        );
                    }
                  }}
                >
                  Aplicar planes al horario
                </button>
                <button
                  className="button ghost"
                  disabled={r.busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "¿Archivar el ciclo? Los planes ya asignados a clases se conservan.",
                      )
                    )
                      void r.act(`${base}/cycles/${c.id}/archive`);
                  }}
                >
                  Archivar ciclo
                </button>
              </div>
            ) : null}
            <details>
              <summary>Ver las sesiones</summary>
              <ul className="content-list">
                {c.sessions.map((s) => (
                  <li key={s.id}>
                    <strong>
                      {day(s.date)} · {s.className}
                    </strong>
                    <p style={{ whiteSpace: "pre-wrap" }}>{s.focus}</p>
                    <p>
                      Plan: {s.planName ?? "Sin asignar"} ·{" "}
                      {s.completedAt ? "Realizada" : "Pendiente"}
                    </p>
                    {!c.archivedAt ? (
                      <form
                        className="stack"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const v = values(e.currentTarget);
                          void r.act(`${base}/cycle-sessions/${s.id}/review`, {
                            complete: v.complete === "on",
                            focus: v.focus,
                            planId: v.planId || null,
                            note: v.note,
                            expectedUpdatedAt: s.updatedAt,
                          });
                        }}
                      >
                        <label className="fieldLabel">
                          Trabajo de esta sesión
                          <textarea
                            className="input"
                            name="focus"
                            defaultValue={s.focus}
                            minLength={3}
                            maxLength={500}
                            required
                          />
                        </label>
                        <label className="fieldLabel">
                          Plan de clase
                          <select
                            className="input"
                            name="planId"
                            defaultValue={s.planId ?? ""}
                          >
                            <option value="">Sin plan asignado</option>
                            {s.planId &&
                            !plans.some((p) => p.id === s.planId) ? (
                              <option value={s.planId}>
                                {s.planName ?? "Plan actual"}
                              </option>
                            ) : null}
                            {plans.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.title}
                              </option>
                            ))}
                          </select>
                        </label>
                        <p className="muted">
                          Cambiar el ciclo no reemplaza un plan ya aplicado. Ese
                          plan se ajusta desde la clase.
                        </p>
                        <label>
                          <input
                            name="complete"
                            type="checkbox"
                            defaultChecked={!!s.completedAt}
                            disabled={s.date.slice(0, 10) > todayInChile()}
                          />{" "}
                          Marcar realizada
                        </label>
                        <label className="fieldLabel">
                          Resultado y ajustes para la siguiente sesión
                          <textarea
                            className="input"
                            name="note"
                            defaultValue={s.note}
                            maxLength={1000}
                          />
                        </label>
                        <button className="button secondary" disabled={r.busy}>
                          Guardar seguimiento
                        </button>
                      </form>
                    ) : (
                      <p>{s.note}</p>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          </section>
        ))
      )}
      <p className="muted">
        Se muestran los últimos 100 ciclos. El seguimiento del ciclo no registra
        asistencia ni modifica los objetivos individuales.
      </p>
    </>
  );
}
type Item = {
  minimumAvailable:number;
  maintenanceDate:string|null;
  id: string;
  name: string;
  category: string;
  quantity: number;
  note: string;
  available: number;
  outstanding: number;
  updatedAt: string;
  archivedAt: string | null;
};
type Loan = {
  id: string;
  studentName: string;
  quantity: number;
  returned: number;
  dueDate: string;
  overdue: boolean;
};
type Detail = {
  loans: Loan[];
  movements: Array<{
    id: string;
    kind: string;
    quantity: number;
    note: string;
    createdAt: string;
  }>;
};
function StockForm({
  item,
  busy,
  onSave,
}: {
  item?: Item;
  busy: boolean;
  onSave: (v: Record<string, string>, form: HTMLFormElement) => void;
}) {
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(values(e.currentTarget), e.currentTarget);
      }}
    >
      <label className="fieldLabel">
        Artículo
        <input
          className="input"
          name="name"
          defaultValue={item?.name}
          minLength={2}
          maxLength={120}
          required
        />
      </label>
      <label className="fieldLabel">
        Categoría
        <input
          className="input"
          name="category"
          defaultValue={item?.category}
          minLength={2}
          maxLength={80}
          placeholder="Por ejemplo: protecciones"
          required
        />
      </label>
      <label className="fieldLabel">
        Cantidad total
        <input
          className="input"
          type="number"
          name="quantity"
          defaultValue={item?.quantity ?? 1}
          min={0}
          max={10000}
          required
        />
      </label>
      <label className="fieldLabel">Mínimo de unidades disponibles para alertar<input className="input" name="minimumAvailable" type="number" min={0} max={10000} defaultValue={item?.minimumAvailable??0} required/></label>
      <p className="muted">Cero desactiva la alerta de stock mínimo.</p>
      <label className="fieldLabel">Próximo mantenimiento<input className="input" name="maintenanceDate" type="date" defaultValue={item?.maintenanceDate?.slice(0,10)??''}/></label>
      <p className="muted">Después de revisar el material, actualiza la fecha o déjala vacía e indica lo realizado en la nota.</p>
      <label className="fieldLabel">
        Estado del material y motivo del ajuste
        <textarea
          className="input"
          name="note"
          defaultValue={item?.note}
          maxLength={500}
        />
      </label>
      <button className="button" disabled={busy}>
        Guardar artículo
      </button>
    </form>
  );
}
function ItemDetails({
  dojoId,
  item,
  students,
  onChanged,
}: {
  dojoId: string;
  item: Item;
  students: DojoStudentListItem[];
  onChanged: () => void;
}) {
  const base = `/dojos/${dojoId}/management`,
    r = useData<Detail>(`${base}/inventory/${item.id}`);
  return (
    <div className="stack">
      {r.status}
      {!item.archivedAt ? (
        <>
          <details>
            <summary>Ajustar artículo</summary>
            <StockForm
              item={item}
              busy={r.busy}
              onSave={async (v) => {
                if (
                  await r.act(
                    `${base}/inventory/${item.id}`,
                    {
                      ...v,
                      quantity: Number(v.quantity),
                      minimumAvailable:Number(v.minimumAvailable),
                      maintenanceDate:v.maintenanceDate||null,
                      expectedUpdatedAt: item.updatedAt,
                    },
                    "put",
                  )
                )
                  onChanged();
              }}
            />
          </details>
          <details>
            <summary>Registrar préstamo</summary>
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const v = values(e.currentTarget);
                if (
                  await r.act(`${base}/inventory/${item.id}/loans`, {
                    ...v,
                    quantity: Number(v.quantity),
                  })
                )
                  onChanged();
              }}
            >
              <label className="fieldLabel">
                Alumno responsable
                <select className="input" name="studentId" required>
                  <option value="">Selecciona un alumno</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fieldLabel">
                Unidades
                <input
                  className="input"
                  type="number"
                  name="quantity"
                  min={1}
                  max={item.available}
                  defaultValue={1}
                  required
                />
              </label>
              <label className="fieldLabel">
                Fecha de devolución
                <input
                  className="input"
                  type="date"
                  name="dueDate"
                  min={todayInChile()}
                  required
                />
              </label>
              <label className="fieldLabel">
                Condición de entrega
                <textarea
                  className="input"
                  name="note"
                  minLength={3}
                  maxLength={500}
                  required
                />
              </label>
              <button
                className="button"
                disabled={r.busy || item.available < 1}
              >
                Guardar préstamo
              </button>
            </form>
          </details>
          <button
            className="button ghost"
            disabled={r.busy || item.outstanding > 0}
            onClick={async () => {
              if (
                window.confirm(
                  "¿Archivar este artículo? Se conserva su historial.",
                )
              )
                if (await r.act(`${base}/inventory/${item.id}/archive`))
                  onChanged();
            }}
          >
            Archivar artículo
          </button>
        </>
      ) : null}
      <h3>Préstamos pendientes</h3>
      {r.data?.loans.length === 0 ? (
        <p>No hay unidades por devolver.</p>
      ) : (
        r.data?.loans.map((l) => (
          <article key={l.id}>
            <strong>{l.studentName}</strong>
            <p>
              {l.quantity - l.returned} unidades pendientes · Devolución:{" "}
              {day(l.dueDate)}
              {l.overdue ? " · Atrasada" : ""}
            </p>
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const v = values(e.currentTarget);
                if (
                  await r.act(`${base}/loans/${l.id}/return`, {
                    quantity: Number(v.quantity),
                    note: v.note,
                    expectedReturned: String(l.returned),
                  })
                )
                  onChanged();
              }}
            >
              <label className="fieldLabel">
                Unidades recibidas
                <input
                  className="input"
                  name="quantity"
                  type="number"
                  min={1}
                  max={l.quantity - l.returned}
                  defaultValue={l.quantity - l.returned}
                  required
                />
              </label>
              <label className="fieldLabel">
                Condición de devolución
                <textarea
                  className="input"
                  name="note"
                  required
                  minLength={3}
                  maxLength={500}
                />
              </label>
              <button className="button secondary" disabled={r.busy}>
                Registrar devolución
              </button>
            </form>
          </article>
        ))
      )}
      <details>
        <summary>Últimos movimientos</summary>
        <ul>
          {r.data?.movements.map((m) => (
            <li key={m.id}>
              {new Date(m.createdAt).toLocaleString("es-CL")} ·{" "}
              {
                (
                  {
                    INITIAL: "Registro inicial",
                    ADJUST: "Ajuste",
                    LOAN: "Préstamo",
                    RETURN: "Devolución",
                  } as Record<string, string>
                )[m.kind]
              }{" "}
              · {m.quantity} unidades<p>{m.note}</p>
            </li>
          ))}
        </ul>
      </details>
      <p className="muted">
        Hasta 200 préstamos abiertos y 100 movimientos recientes del artículo.
      </p>
    </div>
  );
}
function Inventory({ dojoId }: { dojoId: string }) {
  const [selected, setSelected] = useState("");
  const base = `/dojos/${dojoId}/management`,
    r = useData<Item[]>(`${base}/inventory${selected?`?focus=${encodeURIComponent(selected)}`:""}`),
    [search, setSearch] = useState(""),
    [students, setStudents] = useState<DojoStudentListItem[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    getStudentsByDojo(dojoId)
      .then((s) => {
        if (live) setStudents(s);
      })
      .catch((e) => {
        if (live) setError(familyError(e));
      });
    return () => {
      live = false;
    };
  }, [dojoId]);
  return (
    <>
      <p>
        Controla el material de la escuela, sus préstamos y las devoluciones
        completas o parciales.
      </p>
      {r.status}
      <InventoryAlerts key={r.version} dojoId={dojoId} onSelect={id=>{setSearch("");setSelected(id)}}/>
      {selected?<button className="button secondary" onClick={()=>{setSearch("");setSelected("")}}>Ver inventario completo</button>:null}
      {error ? <p role="alert">{error}</p> : null}
      <details className="card">
        <summary>Agregar artículo</summary>
        <StockForm
          busy={r.busy}
          onSave={async (v, form) => {
            if (
              await r.act(`${base}/inventory`, {
                ...v,
                quantity: Number(v.quantity),
                minimumAvailable:Number(v.minimumAvailable),
                maintenanceDate:v.maintenanceDate||null,
              })
            )
              form.reset();
          }}
        />
      </details>
      <label className="fieldLabel">
        Buscar artículo o categoría
        <input
          className="input"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <button className="button ghost" disabled={r.busy} onClick={r.refresh}>
        Actualizar inventario
      </button>
      {r.data?.length === 0 ? (
        <p>No hay artículos registrados.</p>
      ) : (
        r.data
          ?.filter((i) =>
            `${i.name} ${i.category}`
              .toLocaleLowerCase("es")
              .includes(search.toLocaleLowerCase("es")),
          )
          .map((i) => (
            <section className="card stack" key={i.id}>
              <h2>
                {i.name}
                {i.archivedAt ? " · Archivado" : ""}
              </h2>
              <p>
                {i.category} · {i.available} disponibles · {i.outstanding}{" "}
                prestados · {i.quantity} en total
              </p>
              <p>{i.note}</p>
              <button
                className="button secondary"
                onClick={() => setSelected((s) => (s === i.id ? "" : i.id))}
                aria-expanded={selected === i.id}
              >
                Préstamos e historial
              </button>
              {selected === i.id ? (
                <ItemDetails
                  key={`${i.id}:${r.version}`}
                  dojoId={dojoId}
                  item={i}
                  students={students}
                  onChanged={r.refresh}
                />
              ) : null}
            </section>
          ))
      )}
      <p className="muted">
        Hasta 250 artículos, incluidos los archivados. Los ajustes de inventario
        no generan cobros ni gastos en Caja.
      </p>
    </>
  );
}
type BudgetRow = {
  kind: "INCOME" | "EXPENSE";
  category: string;
  label: string;
  planned: number | null;
  actual: number;
  pending: number;
  variance: number | null;
  note: string;
  updatedAt: string | null;
};
type Budget = { month: string; canEdit: boolean; items: BudgetRow[] };
function Budgets({ dojoId }: { dojoId: string }) {
  const [month, setMonth] = useState(todayInChile().slice(0, 7)),
    base = `/dojos/${dojoId}/management`,
    r = useData<Budget>(`${base}/budgets?month=${month}`);
  return (
    <>
      <p>
        Compara lo planificado con los ingresos y gastos registrados en Caja
        para esta escuela.
      </p>
      <label className="fieldLabel">
        Mes del presupuesto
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
      {r.status}
      <BudgetProjection key={month} dojoId={dojoId} month={month} revision={r.version} canCopy={r.data?.canEdit??false} onCopied={r.refresh} />
      <p className="muted">
        Importes en pesos chilenos. Lo realizado corresponde a movimientos
        pagados, según su fecha de registro en Caja. Los pendientes se muestran
        aparte. Las comisiones de tarjetas se consultan en su informe de pagos.
      </p>
      <div className="actionBar">
        <button className="button ghost" disabled={r.busy} onClick={r.refresh}>
          Actualizar comparación
        </button>
        <Link className="button secondary" to={`/dojos/${dojoId}/finance`}>
          Abrir Caja
        </Link>
        <button
          className="button secondary"
          disabled={!r.data}
          onClick={() => {
            if (!r.data) return;
            const csv = [
                "Tipo;Categoría;Planificado CLP;Realizado CLP;Pendiente CLP;Diferencia favorable CLP",
                ...r.data.items.map((i) =>
                  [
                    i.kind === "INCOME" ? "Ingreso" : "Gasto",
                    i.label,
                    i.planned ?? "",
                    i.actual,
                    i.pending,
                    i.variance ?? "",
                  ].join(";"),
                ),
              ].join("\r\n"),
              url = URL.createObjectURL(
                new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }),
              ),
              a = document.createElement("a");
            a.href = url;
            a.download = `presupuesto-${month}.csv`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}
        >
          Descargar comparación
        </button>
      </div>
      {(["INCOME", "EXPENSE"] as const).map((kind) => {
        const rows = r.data?.items.filter((i) => i.kind === kind) ?? [];
        return (
          <section className="card stack" key={kind}>
            <h2>{kind === "INCOME" ? "Ingresos" : "Gastos"}</h2>
            <p>
              Planificado:{" "}
              {rows.some(i=>i.planned!==null)?money(rows.reduce((n, i) => n + (i.planned ?? 0), 0)):"Sin definir"} ·
              Realizado: {money(rows.reduce((n, i) => n + i.actual, 0))} ·
              Pendiente: {money(rows.reduce((n, i) => n + i.pending, 0))}
            </p>
            <p className="muted">{rows.filter(i=>i.planned!==null).length} de {rows.length} categorías con presupuesto definido.</p>
            {rows.map((i) => (
              <details key={`${month}:${kind}:${i.category}:${i.updatedAt}`}>
                <summary>
                  {i.label} ·{" "}
                  {i.planned === null ? "Sin presupuesto" : money(i.planned)}{" "}
                  planificado · {money(i.actual)} realizado
                </summary>
                <p>
                  Pendiente: {money(i.pending)} · Diferencia favorable:{" "}
                  {i.variance === null ? "Sin presupuesto" : money(i.variance)}
                </p>
                <p className="muted">
                  Una diferencia positiva significa{" "}
                  {kind === "INCOME"
                    ? "más ingresos que lo planificado"
                    : "gasto por debajo del presupuesto"}
                  .
                </p>
                {r.data?.canEdit ? (
                  <form
                    className="stack"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const v = values(e.currentTarget);
                      void r.act(
                        `${base}/budgets`,
                        {
                          month,
                          kind,
                          category: i.category,
                          plannedCents: Number(v.planned),
                          note: v.note,
                          ...(i.updatedAt
                            ? { expectedUpdatedAt: i.updatedAt }
                            : {}),
                        },
                        "put",
                      );
                    }}
                  >
                    <label className="fieldLabel">
                      Monto planificado (CLP)
                      <input
                        className="input"
                        name="planned"
                        type="number"
                        min={0}
                        max={2000000000}
                        defaultValue={i.planned ?? ""}
                        required
                      />
                    </label>
                    <label className="fieldLabel">
                      Explicación del presupuesto
                      <textarea
                        className="input"
                        name="note"
                        defaultValue={i.note}
                        maxLength={500}
                      />
                    </label>
                    <button className="button" disabled={r.busy}>
                      Guardar presupuesto
                    </button>
                  </form>
                ) : (
                  <p>{i.note}</p>
                )}
              </details>
            ))}
          </section>
        );
      })}
      <p className="muted">
        El profesor responsable define el presupuesto. Los instructores pueden
        consultar la comparación.
      </p>
    </>
  );
}
export default function SchoolManagementPage() {
  const { dojoId = "", tool = "" } = useParams();
  const online = useNetworkStatus();
  const loadRole = useCallback(async () => {
    const rows = await getMyDojos() as Array<{ id: string; myRole?: string }>;
    return rows.some(row => row.id === dojoId && row.myRole === 'PROFESSOR');
  }, [dojoId]);
  const { data: professorRole } = useAsyncResource(loadRole, online);
  const isProfessor = professorRole === true;
  const titles: Record<string, string> = {
    ciclos: "Ciclos de entrenamiento",
    inventario: "Inventario y préstamos",
    presupuestos: "Presupuestos",
    sedes: "Comparar escuelas",
    documentos: "Documentos de alumnos",
    grupos: "Cambios de grupo",
    mantenimiento: "Mantenimiento del material",
    encuestas: "Encuestas a las familias",
  };
  const currentTool = getSchoolTools(dojoId, true).find(item => item.to === `/dojos/${dojoId}/gestion/${tool}`);
  const currentGroup = SCHOOL_TOOL_GROUPS.find(group => group.id === currentTool?.group);
  const relatedTools = getSchoolTools(dojoId, isProfessor).filter(item => item.group === currentGroup?.id);
  return (
    <div className="stack" key={`${dojoId}:${tool}`}>
      <PageHeader
        title={titles[tool] ?? "Gestión de la escuela"}
        subtitle={currentGroup?.label}
      />
      <nav className="schoolRelated" aria-label="Navegación de herramientas de la escuela">
        <Link className="schoolRelatedBack" to={schoolToolsPath(dojoId, currentGroup?.id)}>
          ← {currentGroup ? `Volver a ${currentGroup.label.toLowerCase()}` : 'Todas las herramientas'}
        </Link>
        {currentGroup && relatedTools.length ? (
          <details className="schoolRelatedMenu" key={`${dojoId}:${tool}`}>
            <summary>Otras herramientas de {currentGroup.label.toLowerCase()}</summary>
            <ul>
              {relatedTools.map(item => (
                <li key={item.key}>
                  <Link to={item.to} aria-current={item.key === currentTool?.key ? 'page' : undefined}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </nav>
      {tool === "ciclos" ? (
        <Cycles dojoId={dojoId} />
      ) : tool === "mantenimiento" ? (
        <EquipmentMaintenance dojoId={dojoId} />
      ) : tool === "encuestas" ? (
        <SurveyManager dojoId={dojoId} />
      ) : tool === "inventario" ? (
        <Inventory dojoId={dojoId} />
      ) : tool === "sedes" ? (<BranchComparison />) : tool === "documentos" ? (<StudentDocumentsManager dojoId={dojoId} />) : tool === "grupos" ? (<GroupChangesInbox dojoId={dojoId} />) : tool === "presupuestos" ? (
        <Budgets dojoId={dojoId} />
      ) : (
        <p>Selecciona una herramienta.</p>
      )}
    </div>
  );
}
