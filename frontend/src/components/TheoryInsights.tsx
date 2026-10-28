import { useState, type FormEvent } from "react";
import { api } from "../api/axios";
import { todayInChile } from "../utils/eventFormat";
import { apiErrorMessage } from "../utils/apiError";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
type Insights = {
  from: string;
  until: string;
  attempts: number;
  skipped: number;
  criteria: string;
  questions: {
    id: string;
    text: string;
    grade: string;
    version: number;
    answered: number;
    correct: number;
    incorrect: number;
    correctPercent: number;
  }[];
};
export default function TheoryInsights({ dojoId }: { dojoId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="card stack"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>Contenidos que necesitan refuerzo</summary>
      {open ? <InsightsReport dojoId={dojoId} /> : null}
    </details>
  );
}
function InsightsReport({ dojoId }: { dojoId: string }) {
  const today = todayInChile(),
    online = useNetworkStatus(),
    [from, setFrom] = useState(today.slice(0, 7) + "-01"),
    [until, setUntil] = useState(today),
    [data, setData] = useState<Insights | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const load = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !online) return;
    setBusy(true);
    setError("");
    try {
      setData(
        (
          await api.get<Insights>(`/dojos/${dojoId}/exam-theory/insights`, {
            params: { from, until },
          })
        ).data,
      );
    } catch (e) {
      setError(apiErrorMessage(e) ?? "No se pudo consultar el análisis.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack">
      <form className="stack" onSubmit={(e) => void load(e)}>
        <label className="fieldLabel">
          Desde
          <input
            className="input"
            type="date"
            required
            max={until}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="fieldLabel">
          Hasta
          <input
            className="input"
            type="date"
            required
            min={from}
            max={today}
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
        </label>
        <button className="button secondary" disabled={busy || !online}>
          Consultar resultados por pregunta
        </button>
      </form>
      {error ? <p role="alert">{error}</p> : null}
      {data ? (
        <>
          <p>{data.attempts} primeros intentos entregados.</p>
          <p className="muted">{data.criteria}</p>
          {data.skipped ? (
            <p role="status">
              {data.skipped} antecedentes requieren revisión por formato
              incompatible.
            </p>
          ) : null}
          {data.questions.length ? (
            <ul className="content-list">
              {data.questions.map((q) => (
                <li key={q.id}>
                  <strong>{q.text}</strong>
                  <p>
                    {q.grade} · Versión {q.version} · {q.correct} de{" "}
                    {q.answered} respuestas correctas ({q.correctPercent}%).
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p>Sin primeras entregas en este período.</p>
          )}
        </>
      ) : null}
    </div>
  );
}
