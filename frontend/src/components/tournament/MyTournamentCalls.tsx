import { getChildCalls } from "../../services/guardians.service";
import { useEffect, useState } from "react";
import {
  getMyTournamentCalls,
  type TournamentCall,
} from "../../services/tournaments.service";
import { useNetworkStatus } from "../../hooks/useNetworkStatus";

export default function MyTournamentCalls({
  studentId,
  dojoId,
}: {
  studentId?: string;
  dojoId?: string;
}) {
  const online = useNetworkStatus();
  const [open, setOpen] = useState(false);
  const [calls, setCalls] = useState<TournamentCall[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!open || !online) return;
    let alive = true;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      void (
        studentId && dojoId
          ? getChildCalls(studentId, dojoId)
          : getMyTournamentCalls()
      )
        .then((rows) => {
          if (alive) {
            setCalls(rows);
            setError(false);
          }
        })
        .catch(() => {
          if (alive) setError(true);
        });
    };
    load();
    const timer = window.setInterval(load, 15000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [open, online, studentId, dojoId]);
  return (
    <section className="card stack">
      <button
        className="button secondary"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {studentId ? "Llamados de torneo del alumno" : "Mis llamados de torneo"}
      </button>
      {open ? (
        <>
          <p className="muted">Se actualiza cada 15 segundos con conexión.</p>
          {!online ? (
            <p>Conecta el dispositivo para consultar la mesa.</p>
          ) : error ? (
            <p role="status">No se pudieron actualizar los llamados.</p>
          ) : null}
          {calls.map((call) => (
            <div key={call.id} role="status">
              <strong>
                {call.tournament} · {call.category}
              </strong>
              <p>
                {call.status === "CALLED"
                  ? "Estás llamado"
                  : "Tu combate está en curso"}{" "}
                · Tatami {call.tatami ?? "por confirmar"} ·{" "}
                {call.scheduledTime ?? call.date}
              </p>
            </div>
          ))}
          {online && !error && !calls.length ? (
            <p>La mesa aún no te ha llamado a un combate.</p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
