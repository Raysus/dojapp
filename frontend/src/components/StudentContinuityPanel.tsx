import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import {
  appendContinuity,
  readStudentContinuity,
  withdrawStudentPause,
  type ContinuityEvent,
  type StudentContinuity,
} from '../services/schoolRecords.service';
import { apiErrorMessage } from '../utils/apiError';
import { todayInChile } from '../utils/eventFormat';
const labels = {
  ACTIVE: 'Activo',
  PAUSED: 'Pausa acordada',
  WITHDRAWN: 'Retiro confirmado',
  PAUSE: 'Pausa individual',
  WITHDRAWAL: 'Retiro confirmado',
  RETURN: 'Reincorporación',
};
export default function StudentContinuityPanel({
  dojoId,
  studentId,
  name,
  canManage,
}: {
  dojoId: string;
  studentId: string;
  name: string;
  canManage: boolean;
}) {
  const online = useNetworkStatus(),
    today = todayInChile();
  const [data, setData] = useState<StudentContinuity | null>(null),
    [retry, setRetry] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [kind, setKind] = useState<ContinuityEvent['kind']>('PAUSE'),
    [start, setStart] = useState(today),
    [end, setEnd] = useState(today),
    [reason, setReason] = useState('');
  const pending = useRef<{ key: string; id: string } | null>(null);
  useEffect(() => {
    let live = true;
    if (online)
      readStudentContinuity(dojoId, studentId)
        .then((result) => {
          if (live) setData(result);
        })
        .catch((e) => {
          if (live)
            setError(
              apiErrorMessage(e) ??
                'No se pudo consultar la continuidad del alumno.',
            );
        });
    return () => {
      live = false;
    };
  }, [dojoId, studentId, retry, online]);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!online || busy || !data || !canManage) return;
    setBusy(true);
    setError('');
    setNotice('');
    const payload = {
      kind,
      startDate: start,
      ...(kind === 'PAUSE' ? { endDate: end } : {}),
      reason: reason.trim(),
      expectedVersion: data.version,
    };
    const key = JSON.stringify(payload);
    if (pending.current?.key !== key)
      pending.current = { key, id: crypto.randomUUID() };
    try {
      setData(
        await appendContinuity(dojoId, studentId, {
          ...payload,
          requestId: pending.current.id,
        }),
      );
      setReason('');
      pending.current = null;
      setNotice(
        'Cambio confirmado. Las cuotas y los pagos conservan su configuración; revisa cualquier ajuste en Finanzas.',
      );
    } catch (e) {
      setError(
        apiErrorMessage(e) ??
          'No se pudo confirmar. Conserva el formulario y actualiza el historial antes de reintentar.',
      );
    } finally {
      setBusy(false);
    }
  };
  const withdraw = async (event: ContinuityEvent) => {
    if (
      !data?.version ||
      busy ||
      !online ||
      !window.confirm(
        '¿Retirar esta pausa desde hoy? El historial anterior se conserva.',
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      setData(
        await withdrawStudentPause(dojoId, studentId, event.id, data.version),
      );
      setNotice('Pausa retirada desde hoy. El historial se conserva.');
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo retirar la pausa.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card stack" aria-label={`Continuidad de ${name}`}>
      <h3>Continuidad de {name}</h3>
      {error ? <p role="alert">{error}</p> : null}
      {notice ? <p role="status">{notice}</p> : null}
      {!online ? (
        <p role="status">
          Necesitas conexión para consultar y confirmar cambios.
        </p>
      ) : null}
      {data ? (
        <>
          <p>
            Estado: <strong>{labels[data.state]}</strong>
          </p>
          <p className="muted">
            Una pausa o retiro no borra el historial ni modifica cuotas. Los
            retiros son confirmaciones del responsable; la falta de asistencia
            no registra un retiro automáticamente.
          </p>
          {data.events.length ? (
            <ul className="content-list">
              {data.events.map((event) => (
                <li key={event.id}>
                  <strong>{labels[event.kind]}</strong> · {event.startDate}
                  {event.endDate ? ` al ${event.endDate}` : ''}
                  <p>{event.reason}</p>
                  {event.cancelledFrom ? (
                    <p>Retirada desde {event.cancelledFrom}.</p>
                  ) : null}
                  {canManage &&
                  event.kind === 'PAUSE' &&
                  !event.cancelledFrom &&
                  event.endDate! >= today ? (
                    <button
                      className="button ghost small"
                      disabled={busy || !online}
                      type="button"
                      onClick={() => void withdraw(event)}
                    >
                      Retirar pausa
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p>Sin cambios de continuidad registrados.</p>
          )}
          {canManage ? (
            <form className="stack" onSubmit={save}>
              <fieldset
                className="stack"
                disabled={busy || !online}
                style={{ border: 0, padding: 0, minWidth: 0 }}
              >
                <label className="fieldLabel">
                  Cambio que deseas registrar
                  <select
                    className="input"
                    value={kind}
                    onChange={(e) => {
                      setKind(e.target.value as typeof kind);
                      setStart(today);
                    }}
                  >
                    <option value="PAUSE">Pausa individual</option>
                    <option value="WITHDRAWAL">
                      Confirmar retiro de la escuela
                    </option>
                    <option value="RETURN">Confirmar reincorporación</option>
                  </select>
                </label>
                <label className="fieldLabel">
                  Fecha de inicio
                  <input
                    className="input"
                    type="date"
                    required
                    min={kind === 'PAUSE' ? today : undefined}
                    max={kind !== 'PAUSE' ? today : undefined}
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                  />
                </label>
                {kind === 'PAUSE' ? (
                  <label className="fieldLabel">
                    Último día de pausa
                    <input
                      className="input"
                      type="date"
                      required
                      min={start}
                      value={end}
                      onChange={(e) => setEnd(e.target.value)}
                    />
                  </label>
                ) : null}
                <label className="fieldLabel">
                  Motivo administrativo
                  <textarea
                    className="input"
                    required
                    minLength={3}
                    maxLength={500}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                <p className="muted">
                  No incluyas diagnósticos ni información clínica. Si
                  corresponde un cambio de cobro, revísalo por separado en
                  Finanzas.
                </p>
                <button type="submit" className="button">
                  {busy ? 'Confirmando…' : 'Confirmar cambio de continuidad'}
                </button>
              </fieldset>
            </form>
          ) : null}
        </>
      ) : online && !error ? (
        <p>Cargando historial…</p>
      ) : null}
      <button
        className="button ghost"
        type="button"
        disabled={busy || !online}
        onClick={() => {
          setError('');
          setRetry((value) => value + 1);
        }}
      >
        Actualizar historial
      </button>
    </section>
  );
}
