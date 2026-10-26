import { useSelectionReset } from '../hooks/useSelectionReset';
import { useEffect, useState } from "react";
import { api } from "../api/axios";
import { todayInChile } from "../utils/eventFormat";
import { familyError } from "../services/family-operations.service";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import type { EnrollmentRow } from "../services/enrollment.service";
type Slot = {
  id: string;
  name: string;
  startTime: string;
  endTime: string | null;
  available: number | null;
};
export default function TrialBooking({
  dojoId,
  row,
  onUpdated,
}: {
  dojoId: string;
  row: EnrollmentRow;
  onUpdated: () => Promise<void>;
}) {
  const online = useNetworkStatus(),
    [open, setOpen] = useState(false),
    [date, setDate] = useState(row.trialDate?.slice(0, 10) ?? todayInChile()),
    [slots, setSlots] = useState<Slot[] | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [retry, setRetry] = useState(0);
  const base = `/dojos/${dojoId}/enrollments/${row.id}`;
  useSelectionReset([open, online, date, base, retry], () => {
    setSlots(null);
    setError('');
  });
  useEffect(() => {
    let live = true;

    if (open && online && date >= todayInChile())
      api
        .get<Slot[]>(`${base}/trial-availability`, { params: { date } })
        .then((r) => {
          if (live) setSlots(r.data);
        })
        .catch((e) => {
          if (live) setError(familyError(e));
        });
    return () => {
      live = false;
    };
  }, [open, online, date, base, retry]);
  const run = async (path: string, body: unknown = {}) => {
    setBusy(true);
    setError("");
    try {
      await api.post(`${base}${path}`, body);
      await onUpdated();
      setRetry((n) => n + 1);
      setNotice("Reserva actualizada.");
    } catch (e) {
      setError(familyError(e));
    } finally {
      setBusy(false);
    }
  };
  if (row.status !== "PENDING_REVIEW" || !row.verifiedAt) return null;
  return (
    <details
      className="card stack"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>Reservar cupo para clase de prueba</summary>
      {open ? (
        <>
          <p>
            La reserva comparte el cupo con los alumnos y las recuperaciones
            confirmadas. Se necesitan las autorizaciones obligatorias vigentes.
          </p>
          {row.trialReservedAt ? (
            <p role="status">
              Hay una reserva guardada para el{" "}
              {row.trialDate?.slice(0, 10).split("-").reverse().join("/")}.
              Puedes cambiarla por otra sesión disponible o cancelarla.
            </p>
          ) : (
            <p>
              Aún no hay un cupo reservado. Guardar una fecha en la etapa de
              inscripción no reserva una plaza.
            </p>
          )}
          {!online ? (
            <p role="status">
              Necesitas conexión para comprobar y reservar cupos.
            </p>
          ) : null}
          {error ? <p role="alert">{error}</p> : null}
          {notice ? <p role="status">{notice}</p> : null}
          <label className="fieldLabel">
            Fecha de prueba
            <input
              className="input"
              type="date"
              min={todayInChile()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="button ghost"
            disabled={!online || busy}
            onClick={() => setRetry((n) => n + 1)}
          >
            Consultar cupos otra vez
          </button>
          {row.trialReservedAt &&
          row.trialDate?.slice(0, 10) === date &&
          slots &&
          !slots.some((s) => s.id === row.trialSlotId) ? (
            <p role="status">
              La sesión reservada no aparece disponible: puede haber terminado,
              cambiado o estar suspendida. Revisa la reserva con la familia.
            </p>
          ) : null}
          {slots?.length === 0 ? (
            <p>No hay sesiones disponibles para esta fecha.</p>
          ) : null}
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void run("/trial", { date, slotId: f.get("slotId") });
            }}
          >
            <label className="fieldLabel">
              Clase
              <select
                className="input"
                name="slotId"
                key={`${date}:${row.trialSlotId ?? ""}:${slots?.length ?? "pending"}`}
                defaultValue={
                  row.trialDate?.slice(0, 10) === date
                    ? (row.trialSlotId ?? "")
                    : ""
                }
                required
                disabled={!online || !slots}
              >
                <option value="">Selecciona una sesión</option>
                {slots?.map((s) => (
                  <option
                    key={s.id}
                    value={s.id}
                    disabled={
                      s.available === 0 &&
                      !(
                        row.trialSlotId === s.id &&
                        row.trialDate?.slice(0, 10) === date
                      )
                    }
                  >
                    {s.name} · {s.startTime} ·{" "}
                    {s.available === null
                      ? "Sin límite configurado"
                      : `${s.available} cupos libres`}
                    {row.trialSlotId === s.id &&
                    row.trialDate?.slice(0, 10) === date
                      ? " · Reserva actual"
                      : ""}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="button"
              disabled={busy || !online || !slots?.length}
            >
              Guardar reserva
            </button>
          </form>
          {row.trialReservedAt ? (
            <button
              className="button ghost"
              disabled={busy || !online}
              onClick={() => {
                if (
                  window.confirm(
                    "¿Cancelar la reserva y liberar el cupo de prueba?",
                  )
                )
                  void run("/trial/cancel");
              }}
            >
              Cancelar reserva de prueba
            </button>
          ) : null}
          <p className="muted">
            La reserva no matricula al alumno ni registra asistencia. Coordina
            la hora con el responsable y revisa suspensiones del calendario.
          </p>
        </>
      ) : null}
    </details>
  );
}
