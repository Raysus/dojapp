import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/axios";
type Data = {
  from: string;
  until: string;
  items: Array<{
    userId: string;
    name: string;
    consecutive: number;
    recorded: number;
    present: number;
    percentage: number;
    consecutiveAlert: boolean;
    lowAttendance: boolean;
  }>;
};
export default function AttendanceAlerts({ dojoId }: { dojoId: string }) {
  const [data, setData] = useState<Data | null>(null),
    [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0),
    [filter, setFilter] = useState("all");
  useEffect(() => {
    let live = true;
    setData(null);
    setFailed(false);
    api
      .get<Data>(`/dojos/${dojoId}/follow-ups/attendance-alerts`)
      .then((r) => {
        if (live) setData(r.data);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [dojoId, retry]);
  const rows =
    data?.items.filter(
      (i) =>
        filter === "all" ||
        (filter === "consecutive" ? i.consecutiveAlert : i.lowAttendance),
    ) ?? [];
  return (
    <section className="card stack" aria-label="Alertas de asistencia">
      <h2>Asistencia que conviene revisar</h2>
      <p className="muted">
        Últimos 28 días completos: tres días registrados consecutivos con
        ausencias sin justificar, o menos de 60% de asistencia con al menos
        cuatro registros. No se cuentan días sin lista. Las ausencias
        justificadas no bajan el porcentaje y cortan la racha.
      </p>
      <label className="fieldLabel">
        Mostrar alertas
        <select
          className="input"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">Todas</option>
          <option value="consecutive">Ausencias consecutivas</option>
          <option value="low">Baja asistencia</option>
        </select>
      </label>
      <button
        type="button"
        className="button ghost small"
        onClick={() => setRetry((v) => v + 1)}
      >
        Actualizar alertas
      </button>
      {failed ? (
        <p role="alert">
          No se pudieron consultar las alertas. Actualiza con conexión; no
          significa que esté todo al día.
        </p>
      ) : !data ? (
        <p>Consultando asistencia…</p>
      ) : !rows.length ? (
        <p>No hay alertas para esta selección.</p>
      ) : (
        <ul className="content-list">
          {rows.map((i) => (
            <li key={i.userId}>
              <strong>{i.name}</strong>
              <p>
                {i.consecutiveAlert
                  ? `${i.consecutive} días registrados consecutivos sin asistir. `
                  : ""}
                {i.lowAttendance
                  ? `${i.percentage}% de asistencia (${i.present}/${i.recorded} registros).`
                  : ""}
              </p>
              <Link
                className="link"
                to={`/dojos/${dojoId}/students/${i.userId}`}
              >
                Abrir ficha y revisar el contacto familiar
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="muted">
        Estas señales ayudan a revisar cada caso. No cambian la matrícula ni
        envían mensajes a la familia.
      </p>
    </section>
  );
}
