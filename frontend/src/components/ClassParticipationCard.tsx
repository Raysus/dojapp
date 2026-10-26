import { useEffect, useState } from 'react';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { apiErrorMessage } from '../utils/apiError';
import {
  listClassIntentions,
  confirmClass,
  checkinClass,
  type ClassIntentions,
  type ClassIntention,
} from '../services/classParticipation.service';
const stamp = (value: string) =>
  new Intl.DateTimeFormat('es-CL', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Santiago' }).format(
    new Date(value),
  );
export function ClassParticipationCard({ dojoId, studentId }: { dojoId: string; studentId: string }) {
  return <Content key={`${dojoId}:${studentId}`} dojoId={dojoId} studentId={studentId} />;
}
function Content({ dojoId, studentId }: { dojoId: string; studentId: string }) {
  const online = useNetworkStatus();
  const [data, setData] = useState<ClassIntentions | null>(null),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  const token = fragment.get('dojo') === dojoId ? fragment.get('checkin') : null;
  useEffect(() => {
    if (!online) return;
    let mounted = true;
    void listClassIntentions(dojoId, studentId)
      .then((value) => {
        if (mounted) {
          setData(value);
          setError('');
        }
      })
      .catch((e) => {
        if (mounted) setError(apiErrorMessage(e) ?? 'No se pudieron consultar las clases.');
      });
    return () => {
      mounted = false;
    };
  }, [dojoId, studentId, online, revision]);
  const act = async (session?: ClassIntention, attending = true) => {
    if (busy || !online) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (session) {
        await confirmClass(dojoId, studentId, session, attending);
        setMessage('Confirmación actualizada. No equivale a asistencia registrada.');
      } else if (token) {
        const result = await checkinClass(studentId, token);
        setMessage(result.message);
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
      setRevision((v) => v + 1);
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo completar el registro. Actualiza e inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card stack">
      <h2>Confirmar asistencia a clase</h2>
      <p>
        Indica si asistirás. El plazo cierra 30 minutos antes del inicio, en horario de Chile. No reserva cupos ni
        reemplaza un aviso de ausencia o la asistencia que registra el profesor.
      </p>
      {!online && (
        <p role="status">
          Necesitas conexión para consultar y confirmar. No se enviarán confirmaciones fuera de plazo.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      <button type="button" className="button" disabled={!online || busy} onClick={() => setRevision((v) => v + 1)}>
        Actualizar clases
      </button>
      {token && (
        <div className="stack">
          <p>
            Hay un código QR de llegada. Confirma que estás en la clase y que seleccionaste al alumno correcto. El
            profesor revisará el registro.
          </p>
          <button
            type="button"
            className="button primary"
            disabled={!online || busy || !data?.canAct}
            onClick={() => void act()}
          >
            Registrar llegada con QR para este alumno
          </button>
        </div>
      )}
      {data && !data.canAct && <p>Tu apoderado adulto puede confirmar desde su cuenta.</p>}
      {data?.sessions.length === 0 && <p>No hay clases asignadas en los próximos 14 días.</p>}
      {data?.sessions.map((session) => (
        <div className="stack" key={`${session.date}:${session.slotId}`}>
          <strong>
            {session.date} · {session.startTime} · {session.name}
          </strong>
          <span>Confirma hasta {stamp(session.closesAt)}.</span>
          <span>
            {session.confirmation?.stale
              ? 'El horario cambió: revisa y confirma de nuevo.'
              : session.confirmation
                ? session.confirmation.attending
                  ? 'Confirmaste que asistirás.'
                  : 'Indicaste que no asistirás.'
                : 'Sin confirmar.'}
          </span>
          {session.open ? (
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <button
                className="button"
                type="button"
                disabled={!online || busy}
                onClick={() => void act(session, true)}
              >
                Asistiré
              </button>
              <button
                className="button secondary"
                type="button"
                disabled={!online || busy}
                onClick={() => void act(session, false)}
              >
                No asistiré
              </button>
            </div>
          ) : (
            <span className="muted">{data.canAct ? 'Plazo cerrado.' : 'Confirmación a cargo del apoderado.'}</span>
          )}
        </div>
      ))}
    </section>
  );
}
