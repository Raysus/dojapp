import NoteTemplates from './NoteTemplates';
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "../api/axios";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { todayInChile } from "../utils/eventFormat";
import { apiErrorMessage } from "../utils/apiError";
import FamilyPaymentManager from "./FamilyPaymentManager";
type People = {
  students: { id: string; name: string }[];
  slots: {
    id: string;
    name: string | null;
    weekday: number;
    startTime: string;
    endTime: string | null;
  }[];
};
export default function QuickRecordsCard({
  dojoId,
  canManage,
}: {
  dojoId: string;
  canManage: boolean;
}) {
  const [open, setOpen] = useState(false),
    [kind, setKind] = useState<"OBSERVATION" | "JUSTIFICATION" | "PAYMENT">(
      "OBSERVATION",
    );
  return (
    <section className="card stack">
      <button
        className="button secondary"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        Registro rápido
      </button>
      {open ? (
        <>
          <p>
            Registra una observación, justifica una ausencia o incorpora un pago
            recibido.
          </p>
          <label className="fieldLabel">
            Tipo de registro
            <select
              className="input"
              value={kind}
              onChange={(e) => setKind(e.target.value as typeof kind)}
            >
              <option value="OBSERVATION">Observación del alumno</option>
              <option value="JUSTIFICATION">Justificación de ausencia</option>
              {canManage ? (
                <option value="PAYMENT">Pago o abono recibido</option>
              ) : null}
            </select>
          </label>
          {kind === "PAYMENT" && canManage ? (
            <FamilyPaymentManager dojoId={dojoId} agreements={[]} paymentsOnly />
          ) : (
            <QuickNoteForm
              key={`${dojoId}-${kind}`}
              dojoId={dojoId}
              kind={kind === "JUSTIFICATION" ? "JUSTIFICATION" : "OBSERVATION"}
            />
          )}
        </>
      ) : null}
    </section>
  );
}
function QuickNoteForm({
  dojoId,
  kind,
}: {
  dojoId: string;
  kind: "OBSERVATION" | "JUSTIFICATION";
}) {
  const online = useNetworkStatus(),
    [data, setData] = useState<People | null>(null),
    [studentId, setStudentId] = useState(""),
    [date, setDate] = useState(todayInChile()),
    [slotId, setSlotId] = useState(""),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [retry, setRetry] = useState(0);
  const [history, setHistory] = useState<
      { id: string; kind: string; date: string; note: string }[] | null
    >(null),
    [historyRetry, setHistoryRetry] = useState(0),
    [historyError, setHistoryError] = useState("");
  useEffect(() => {
    let live = true;
    if (studentId && online)
      api
        .get<{ id: string; kind: string; date: string; note: string }[]>(
          `/dojos/${dojoId}/quick-records`,
          { params: { studentId } },
        )
        .then((result) => {
          if (live) {
            setHistory(result.data);
            setHistoryError("");
          }
        })
        .catch((e) => {
          if (live) {
            setHistory(null);
            setHistoryError(
              apiErrorMessage(e) ??
                "No se pudo consultar el historial de registros.",
            );
          }
        });
    return () => {
      live = false;
    };
  }, [dojoId, studentId, online, historyRetry]);
  const pending = useRef<{ key: string; requestId: string } | null>(null);
  useEffect(() => {
    let live = true;
    api
      .get<People>(`/dojos/${dojoId}/quick-records/people`)
      .then((result) => {
        if (live) {
          setData(result.data);
          setError("");
        }
      })
      .catch((e) => {
        if (live)
          setError(apiErrorMessage(e) ?? "No se pudo consultar el listado.");
      });
    return () => {
      live = false;
    };
  }, [dojoId, retry]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!online || busy || !studentId || note.trim().length < 3) return;
    const payload = {
        studentId,
        date,
        kind,
        note: note.trim(),
        ...(slotId ? { slotId } : {}),
      },
      key = JSON.stringify(payload);
    if (pending.current?.key !== key)
      pending.current = { key, requestId: crypto.randomUUID() };
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api.post(`/dojos/${dojoId}/quick-records`, {
        ...payload,
        requestId: pending.current.requestId,
      });
      pending.current = null;
      setNote("");
      setHistoryRetry((n) => n + 1);
      setNotice(
        kind === "JUSTIFICATION"
          ? "Ausencia justificada. La asistencia original se conserva."
          : "Observación registrada para el equipo docente.",
      );
    } catch (e) {
      setError(
        apiErrorMessage(e) ??
          "No se pudo confirmar el registro. Puedes reintentar sin duplicarlo.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="stack" onSubmit={(event) => void save(event)}>
      {error ? (
        <p role="alert" className="alert error">
          {error}
        </p>
      ) : null}
      {notice ? <p role="status">{notice}</p> : null}
      {!online ? (
        <p role="status">Necesitas conexión para confirmar este registro.</p>
      ) : null}
      {data ? (
        <>
          <label className="fieldLabel">
            Alumno
            <select
              className="input"
              required
              disabled={busy}
              value={studentId}
              onChange={(e) => {
                setStudentId(e.target.value);
                setHistory(null);
                setHistoryError("");
              }}
            >
              <option value="">Seleccionar alumno</option>
              {data.students.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </label>
          <label className="fieldLabel">
            Fecha
            <input
              className="input"
              type="date"
              required
              max={todayInChile()}
              disabled={busy}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setSlotId("");
              }}
            />
          </label>
          {kind === "JUSTIFICATION" ? (
            <label className="fieldLabel">
              Clase
              <select
                className="input"
                disabled={busy}
                value={slotId}
                onChange={(e) => setSlotId(e.target.value)}
              >
                <option value="">Lista del día</option>
                {data.slots
                  .filter(
                    (row) => row.weekday === (new Date(date).getUTCDay() || 7),
                  )
                  .map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name ?? "Clase"} · {row.startTime}
                    </option>
                  ))}
              </select>
            </label>
          ) : null}
          <label className="fieldLabel">
            {kind === "JUSTIFICATION"
              ? "Motivo de la justificación"
              : "Observación"}
            <textarea
              className="input"
              required
              minLength={3}
              maxLength={500}
              disabled={busy}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <NoteTemplates dojoId={dojoId} kind={kind} onInsert={value=>{if(!note.trim()||window.confirm('¿Reemplazar el texto actual por esta plantilla?'))setNote(value)}} />
          <p className="muted">
            Usa información administrativa. Los antecedentes de salud se
            registran en la ficha autorizada del alumno.
          </p>
          <button className="button" disabled={busy || !online} type="submit">
            {busy ? "Guardando…" : "Guardar registro"}
          </button>
          {studentId ? (
            <details className="stack">
              <summary>Historial de observaciones y justificaciones</summary>
              <p className="muted">
                Últimos 100 registros rápidos de este alumno.
              </p>
              {historyError ? (
                <p role="status">{historyError}</p>
              ) : history ? (
                history.length ? (
                  <ul className="content-list">
                    {history.map((row) => (
                      <li key={row.id}>
                        <strong>
                          {row.kind === "JUSTIFICATION"
                            ? "Justificación"
                            : "Observación"}
                        </strong>{" "}
                        · {row.date.slice(0, 10)}
                        <p>{row.note}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Sin registros rápidos para este alumno.</p>
                )
              ) : (
                <p>Cargando registros…</p>
              )}
              <button
                className="button ghost"
                type="button"
                disabled={busy || !online}
                onClick={() => setHistoryRetry((n) => n + 1)}
              >
                Actualizar historial de registros
              </button>
            </details>
          ) : null}
        </>
      ) : (
        <button
          className="button ghost"
          type="button"
          disabled={busy || !online}
          onClick={() => setRetry((n) => n + 1)}
        >
          Actualizar alumnos
        </button>
      )}
    </form>
  );
}
