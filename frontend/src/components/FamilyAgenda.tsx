import CalendarSubscription from './CalendarSubscription';
import { groupAgenda, agendaCalendar, type AgendaItem } from '../platform/familyAgenda';
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/axios";
import { apiErrorMessage } from "../utils/apiError";
type Agenda = {
  today: string;
  until: string;
  classDays: number;
  items: AgendaItem[];
  children?: Array<{ id: string; name: string }>;
};
const labels: Record<string, string> = {
  CLASS: "Clase",
  CLASS_CANCELLED: "Clase suspendida",
  EVENT: "Actividad",
  PAYMENT: "Pago",
  EXAM: "Examen",
  TOURNAMENT: "Torneo",
};
export default function FamilyAgenda() {
  const [data, setData] = useState<Agenda | null>(null),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  const [limit, setLimit] = useState(12);
  const [exportNotice, setExportNotice] = useState("");
  const [child, setChild] = useState(""),
    [kind, setKind] = useState("");
  useEffect(() => setLimit(12), [child, kind, retry]);
  useEffect(() => {
    let live = true;
    setData(null);
    setError("");
    api
      .get<Agenda>("/guardians/me/children/agenda")
      .then((r) => {
        if (live) setData(r.data);
      })
      .catch((e) => {
        if (live)
          setError(apiErrorMessage(e) ?? "No se pudo cargar la agenda.");
      });
    return () => {
      live = false;
    };
  }, [retry]);
  const children = data?.children?.map(c => [c.id, c.name]) ?? [
    ...new Map(
      data?.items.map((i) => [i.studentId, i.childName]) ?? [],
    ).entries(),
  ];
  const items = groupAgenda(
    data?.items.filter(
      (i) => (!child || i.studentId === child) && (!kind || i.kind === kind),
    ) ?? []);
  return (
    <section className="card stack" aria-label="Agenda de toda la familia">
      <h2>Agenda de toda la familia</h2>
      <p className="muted">
        Clases de las próximas dos semanas y actividades y vencimientos de los
        próximos 30 días. Incluye pagos vencidos y convocatorias sin fecha
        confirmada.
      </p>
      <div className="formGrid">
        <label className="fieldLabel">
          Alumno en la agenda
          <select
            className="input"
            value={child}
            onChange={(e) => setChild(e.target.value)}
          >
            <option value="">Todos mis hijos</option>
            {children.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="fieldLabel">
          Tipo de actividad
          <select
            className="input"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="">Todas las actividades</option>
            {Object.entries(labels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button
        type="button"
        className="button ghost small"
        onClick={() => setRetry((v) => v + 1)}
      >
        Actualizar agenda
      </button>
      <button className="button secondary small" type="button" disabled={!items.some(i => i.date)} onClick={() => {
        const exported = agendaCalendar(items);
        if (!exported.included) { setExportNotice('No hay actividades con fecha y hora válidas para exportar.'); return; }
        const url = URL.createObjectURL(new Blob([exported.text], { type: 'text/calendar;charset=utf-8' }));
        const link = document.createElement('a'); link.href = url; link.download = 'dojirapp-agenda.ics'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        setExportNotice(`${exported.included} actividades exportadas. ${exported.skipped} sin fecha confirmada u hora válida omitidas.`);
      }}>Agregar esta selección a mi calendario</button>
      <CalendarSubscription/>
      <p className="muted">Se descarga una copia para importar en tu calendario. No se actualizará automáticamente; revisa los cambios en Dojirapp. Las actividades compartidas aparecen una sola vez y los cobros siguen separados por alumno.</p>
      {exportNotice && <p role="status">{exportNotice}</p>}
      {error ? (
        <p role="alert">{error} Intenta actualizar con conexión.</p>
      ) : !data ? (
        <p>Cargando agenda…</p>
      ) : !items.length ? (
        <p>No hay actividades para esta selección.</p>
      ) : (
        <ul className="content-list">
          {items.slice(0, limit).map((i) => (
            <li key={i.id}>
              <small>
                {i.date
                  ? new Intl.DateTimeFormat("es-CL", {
                      day: "numeric",
                      month: "short",
                      timeZone: "UTC",
                    }).format(new Date(i.date))
                  : "Sin fecha confirmada"}
                {i.time ? ` · ${i.time}` : ""} · {labels[i.kind]}
              </small>
              <p>
                <strong>{i.title}</strong>
              </p>
              <p>
                {i.members.map(member => member.childName).join(", ")} · {i.dojoName}
              </p>
              <p className="muted">{i.detail}</p>
              {i.members.map(member => <Link key={member.id} className="link" style={{ marginRight: 12 }} to={`/familia?${new URLSearchParams({ hijo: member.studentId, dojo: member.dojoId, ver: member.view })}`}>
                {i.members.length > 1 ? `Ver ${member.childName}` : 'Ver detalle'}
              </Link>)}
            </li>
          ))}
        </ul>
      )}
      {data && items.length > limit ? (
        <button
          type="button"
          className="button secondary"
          onClick={() => setLimit((v) => v + 12)}
        >
          Ver más actividades ({items.length - limit} restantes)
        </button>
      ) : null}
    </section>
  );
}
