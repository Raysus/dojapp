import { readCalendar, effectiveClass, CALENDAR_CHANGED, type CalendarChange } from '../services/schoolOperations.service';
import { BLOCK_LABEL } from "../platform/lessonPlan";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/axios";
import { getClassPlan, type ClassPlan } from "../services/lessonPlans.service";
import {
  getClassClosure,
  type ClosureView,
} from "../services/classClosure.service";
import { type ClassSlot } from "../services/schedule.service";
import { todayInChile, timeInChile } from "../utils/eventFormat";
import { professorDojoPath } from "../platform/routes";
type Student = {
  id: string;
  name: string | null;
  grade?: { id: string; name: string } | null;
};
type Material = {
  id: string;
  title: string;
  gradeId: string | null;
  staffOnly?: boolean;
};
type Roster = {
  userId: string;
  name: string;
  justified: boolean;
  makeup: boolean;
  participation: string;
};
function nextSession(slots: ClassSlot[], changes: CalendarChange[]) {
  const today = todayInChile(),
    time = timeInChile();
  for (let offset = 0; offset < 31; offset++) {
    const day = new Date(new Date(today).getTime() + offset * 86400000),
      date = day.toISOString().slice(0, 10);
    const slot = slots.map(s => effectiveClass(s, date, changes)).filter((s): s is NonNullable<typeof s> => !!s)
      .filter(
        (s) =>
          s.weekday === (day.getUTCDay() || 7) &&
          (offset > 0 || s.startTime > time),
      )
      .sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
    if (slot) return { slot, date };
  }
  return null;
}
export default function ClassPreparation({
  dojoId,
  slots,
  students,
  materials,
  materialsReady = true,
}: {
  dojoId: string;
  slots: ClassSlot[];
  students: Student[];
  materials: Material[];
  materialsReady?: boolean;
}) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((v) => v + 1), 60000);
    return () => clearInterval(timer);
  }, []);
  const [calendar, setCalendar] = useState<CalendarChange[] | null>(null), [calendarError, setCalendarError] = useState('');
  useEffect(() => {
    let live = true; setCalendarError('');
    readCalendar(dojoId).then(rows => { if (live) setCalendar(rows) }).catch(() => { if (live) { setCalendar(null); setCalendarError('No se pudieron comprobar los cambios del calendario.'); } });
    const refresh = () => setTick(n => n + 1);
    window.addEventListener(CALENDAR_CHANGED, refresh);
    return () => { live = false; window.removeEventListener(CALENDAR_CHANGED, refresh); };
  }, [dojoId, tick]);
  const next = useMemo(() => calendar ? nextSession(slots, calendar) : null, [slots, tick, calendar]);
  const [roster, setRoster] = useState<Roster[] | null>(null),
    [plan, setPlan] = useState<ClassPlan | null>(null),
    [closure, setClosure] = useState<ClosureView | null>(null),
    [errors, setErrors] = useState<string[]>([]),
    [retry, setRetry] = useState(0);
  const date = next?.date,
    slotId = next?.slot.id;
  useEffect(() => {
    let live = true;
    setRoster(null);
    setPlan(null);
    setClosure(null);
    setErrors([]);
    if (!date || !slotId) return;
    void Promise.allSettled([
      api.get<Roster[]>(`/dojos/${dojoId}/attendance`, {
        params: { date, slotId },
      }),
      getClassPlan(dojoId, date, slotId),
      getClassClosure(dojoId, date, slotId),
    ]).then(([r, p, c]) => {
      if (!live) return;
      if (r.status === "fulfilled")
        setRoster(
          r.value.data.map((x) => ({
            userId: x.userId,
            name: x.name,
            justified: x.justified,
            makeup: x.makeup,
            participation: x.participation,
          })),
        );
      if (p.status === "fulfilled") setPlan(p.value);
      if (c.status === "fulfilled") setClosure(c.value);
      setErrors(
        [
          r.status === "rejected" ? "lista" : null,
          p.status === "rejected" ? "plan" : null,
          c.status === "rejected" ? "cierre anterior" : null,
        ].filter((v): v is string => !!v),
      );
    });
    return () => {
      live = false;
    };
  }, [dojoId, date, slotId, retry]);
  const expected = roster?.filter((r) => !r.justified) ?? [],
    grades = new Map(students.map((s) => [s.id, s.grade]));
  const gradeIds = new Set(
    expected.flatMap((r) =>
      grades.get(r.userId)?.id ? [grades.get(r.userId)!.id] : [],
    ),
  );
  const useful = materials.filter((m) => !m.gradeId || gradeIds.has(m.gradeId));
  if (calendarError || !calendar) return <section className="card stack"><h3>Prepara tu próxima clase</h3><p role={calendarError ? 'alert' : 'status'}>{calendarError || 'Consultando el calendario…'}</p>{calendarError && <button className="button secondary small" type="button" onClick={() => setTick(n => n + 1)}>Reintentar calendario</button>}</section>;
  if (!next)
    return (
      <section className="card stack">
        <h3>Prepara tu próxima clase</h3>
        <p>
          {slots.length ? 'No hay clases disponibles en los próximos 30 días. Revisa las suspensiones publicadas.' : 'Configura el horario para reunir aquí la lista, los objetivos y el material.'}
        </p>
        <Link className="link" to={`/dojos/${dojoId}/horario`}>
          Configurar horario
        </Link>
      </section>
    );
  return (
    <section
      className="card stack"
      aria-label="Preparación de la próxima clase"
    >
      <h3>Prepara tu próxima clase</h3>
      <p>
        <strong>{next.slot.name}</strong> ·{" "}
        {new Intl.DateTimeFormat("es-CL", {
          weekday: "long",
          day: "numeric",
          month: "short",
          timeZone: "UTC",
        }).format(new Date(next.date))}{" "}
        · {next.slot.startTime}
        {next.slot.endTime ? `–${next.slot.endTime}` : ""}
      </p>
      {next.slot.calendarNote && <p className="alert">{next.slot.calendarNote}</p>}
      {errors.length ? (
        <p role="alert">
          No se pudo consultar: {errors.join(", ")}.{" "}
          <button
            className="button ghost small"
            type="button"
            onClick={() => setRetry((v) => v + 1)}
          >
            Reintentar
          </button>
        </p>
      ) : null}
      {!roster && !errors.includes("lista") ? (
        <p>Cargando preparación…</p>
      ) : roster ? (
        <>
          <p>
            {expected.length} alumnos esperados ·{" "}
            {expected.filter((r) => r.makeup).length} recuperaciones ·{" "}
            {expected.filter((r) => r.participation !== "ACTIVE").length} con
            participación pendiente o suspendida.
          </p>
          <details>
            <summary>Ver alumnos y grados</summary>
            <ul className="content-list">
              {roster.map((r) => (
                <li key={r.userId}>
                  {r.name} ·{" "}
                  {grades.get(r.userId)?.name ?? "Sin grado asignado"}
                  {r.justified
                    ? " · Ausencia justificada"
                    : r.makeup
                      ? " · Recuperación"
                      : ""}
                  {r.participation !== "ACTIVE"
                    ? " · Revisar autorizaciones"
                    : ""}
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : null}
      <details>
        <summary>Objetivos y trabajo anterior</summary>
        <p>
          <strong>Plan:</strong>{" "}
          {plan?.plan?.title ??
            (errors.includes("plan") ? "No disponible" : "Sin plan asignado")}
        </p>
        {plan?.plan?.focus ? <p>{plan.plan.focus}</p> : null}
        {plan?.plan?.blocks.length ? (
          <ul>
            {plan.plan.blocks.map((b, i) => (
              <li key={i}>
                {b.minutes} min · {b.notes || BLOCK_LABEL[b.kind]}
              </li>
            ))}
          </ul>
        ) : null}
        <p>
          <strong>Para retomar:</strong>{" "}
          {closure?.previous?.nextClass ||
            (errors.includes("cierre anterior")
              ? "No disponible"
              : "Sin objetivos registrados en el cierre anterior.")}
        </p>
        <Link className="link" to={`/dojos/${dojoId}/planes-de-clase`}>
          Revisar planes de clase
        </Link>
      </details>
      <details>
        <summary>
          Material relacionado con los grados del grupo ({useful.length})
        </summary>
        {!materialsReady ? (
          <p>
            El material o los grados no están disponibles todavía. Revisa el
            estado de carga de la escuela.
          </p>
        ) : roster ? (
          useful.length ? (
            <ul className="content-list">
              {useful.map((m) => (
                <li key={m.id}>
                  {m.title}
                  {m.staffOnly ? " · Solo equipo docente" : ""}
                </li>
              ))}
            </ul>
          ) : (
            <p>No hay material para estos grados.</p>
          )
        ) : (
          <p>La selección de material requiere cargar la lista.</p>
        )}
        <Link className="link" to={`${professorDojoPath(dojoId)}/material`}>
          Abrir material de la escuela
        </Link>
      </details>
      <div className="cashMove-actions">
        <Link
          className="button"
          to={`/dojos/${dojoId}/attendance?${new URLSearchParams({ date: next.date, slot: next.slot.id })}`}
        >
          Abrir clase y preparar copia sin conexión
        </Link>
      </div>
      <p className="muted">
        La lista puede cambiar. Consulta las restricciones de entrenamiento
        únicamente en la ficha o lista autorizada del tatami.
      </p>
    </section>
  );
}
