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
  const [loadedAt, setLoadedAt] = useState(Date.now);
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
          setLoadedAt(Date.now());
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
        window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      }
      setRevision((v) => v + 1);
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo completar el registro. Actualiza e inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  };
  const sessions = data?.sessions ?? [];
  const next = sessions.find(session => Date.parse(session.closesAt) + 30 * 60000 > loadedAt) ?? sessions[0];
  const renderSession = (session: ClassIntention) => {
    const confirmation = session.confirmation;
    const decision = confirmation
      ? confirmation.byGuardian
        ? confirmation.attending ? 'Tu apoderado indicó que asistirías.' : 'Tu apoderado indicó que no asistirías.'
        : confirmation.attending ? 'Confirmación registrada: asistirá.' : 'Confirmación registrada: no asistirá.'
      : null;
    return <div className="stack" key={`${session.date}:${session.slotId}`}>
      <strong>{session.date} · {session.startTime} · {session.name}</strong>
      {session.absenceJustified ? <>
        <span className="pill">Ausencia justificada</span>
        {decision && <details><summary>Confirmación anterior</summary><p>{decision}</p></details>}
      </> : <>
        <span>{confirmation?.stale ? 'El horario cambió. Revisa y confirma de nuevo.' : decision ?? 'Sin confirmar.'}</span>
        {session.open ? <>
          <span>Confirma hasta {stamp(session.closesAt)}.</span>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button className="button" type="button" disabled={!online || busy} onClick={() => void act(session, true)}>Asistiré</button>
            <button className="button secondary" type="button" disabled={!online || busy} onClick={() => void act(session, false)}>No asistiré</button>
          </div>
        </> : data?.canAct && <span className="muted">Plazo cerrado.</span>}
      </>}
    </div>;
  };
  return (
    <section className="card stack">
      <h2>Confirmar asistencia a clase</h2>
      {!online && (
        <p role="status">
          Necesitas conexión para consultar y confirmar. No se enviarán confirmaciones fuera de plazo.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {token && (
        <div className="stack">
          <p>{data?.canAct === false
            ? 'Tu apoderado puede registrar tu llegada con este QR desde su cuenta.'
            : 'Usa el QR al llegar a la clase. El profesor revisará el registro de llegada.'}</p>
          {data?.canAct && <button
            type="button"
            className="button primary"
            disabled={!online || busy || !data?.canAct}
            onClick={() => void act()}
          >
            Registrar llegada con QR para este alumno
          </button>}
        </div>
      )}
      {data?.canAct === false && <p>Tu apoderado adulto puede confirmar desde su cuenta.</p>}
      {data?.sessions.length === 0 && <p>No hay clases asignadas en los próximos 14 días.</p>}
      {next && renderSession(next)}
      {sessions.length > 1 && <details><summary>Ver otras clases</summary>{sessions.filter(session => session !== next).map(renderSession)}</details>}
      <p className="muted">El plazo de confirmación cierra 30 minutos antes del inicio. El profesor registra la asistencia al pasar lista.</p>
      <button type="button" className="button ghost" disabled={!online || busy} onClick={() => setRevision((v) => v + 1)}>
        Actualizar clases
      </button>
    </section>
  );
}
