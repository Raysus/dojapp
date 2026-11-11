import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import PublicShell from '../components/PublicShell';
import LoadingCard from '../components/ui/LoadingCard';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { cancelEventRegistration, eventRegistrationPath, getRegistrationEvent, getRegistrationTargets, joinEvent } from '../services/eventRegistration.service';
import { apiErrorMessage } from '../utils/apiError';
import { formatEventWhen } from '../utils/eventFormat';

export default function EventRegistrationPage() {
  const { eventId = '' } = useParams();
  return <EventRegistration key={eventId} eventId={eventId} />;
}

function EventRegistration({ eventId }: { eventId: string }) {
  const { user, loading: authLoading } = useAuth();
  const actorId = user?.sub;
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => getRegistrationEvent(eventId), [eventId]);
  const loadMine = useCallback(async () => actorId ? getRegistrationTargets(eventId) : [], [actorId, eventId]);
  const event = useAsyncResource(load, !!eventId, revision);
  const targets = useAsyncResource(loadMine, !!user && !!event.data, revision);
  const info = event.data;

  async function change(studentId: string, join: boolean) {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      if (join) {
        const result = await joinEvent(eventId, studentId);
        setNotice(result.status === 'CONFIRMED' ? 'Inscripción confirmada.' : 'Quedaste en la lista de espera.');
      } else {
        await cancelEventRegistration(eventId, studentId);
        setNotice('Inscripción cancelada.');
      }
      setRevision(value => value + 1);
    } catch (cause) {
      setError(apiErrorMessage(cause) ?? 'No se pudo actualizar la inscripción.');
    } finally {
      setBusy(false);
    }
  }

  return <PublicShell>
    <section className="publicHero">
      <h1>{info?.title ?? 'Inscripción al evento'}</h1>
      {info && <p>{info.school} · {formatEventWhen(info.date, info.time)}{info.place ? ` · ${info.place}` : ''}</p>}
    </section>
    {event.loading && <LoadingCard message="Cargando evento…" />}
    {event.error && <p role="alert" className="alert error">{apiErrorMessage(event.error) ?? 'No se pudo consultar el evento.'}</p>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert" className="alert error">{error}</p>}
    {info && <section className="card stack">
      {info.body && <p>{info.body}</p>}
      <h2>Inscripciones</h2>
      <p>{!info.open ? 'Inscripciones cerradas' : info.available > 0
        ? `${info.available} cupos disponibles` : 'Cupos completos. Puedes anotarte en la lista de espera.'}</p>
      {authLoading || targets.loading ? <LoadingCard message="Consultando tus inscripciones…" /> : null}
      {!authLoading && !user && info.open && <Link className="button" to="/login"
        state={{ returnTo: eventRegistrationPath(eventId) }}>Iniciar sesión para inscribirme</Link>}
      {targets.error && <p role="alert">{apiErrorMessage(targets.error) ?? 'No se pudieron cargar tus inscripciones.'}</p>}
      {targets.data?.length === 0 && <p>Para inscribirte, entra con la cuenta del alumno adulto o de su apoderado vinculado a esta escuela.</p>}
      {targets.data?.map(target => <article className="card stack" key={target.studentId}>
        <h3>{target.name}</h3>
        <p>{target.status === 'CONFIRMED' ? 'Inscripción confirmada'
          : target.status === 'WAITLISTED' ? 'En lista de espera' : 'Sin inscripción'}</p>
        {target.status && info.canCancel && <button className="button secondary" type="button" disabled={busy}
          onClick={() => void change(target.studentId, false)}>Cancelar inscripción</button>}
        {!target.status && info.open && <button className="button" type="button" disabled={busy}
          onClick={() => void change(target.studentId, true)}>{info.available ? 'Inscribir' : 'Anotar en lista de espera'}</button>}
      </article>)}
      {user && <button className="button ghost" type="button" disabled={busy}
        onClick={() => setRevision(value => value + 1)}>Actualizar inscripciones</button>}
    </section>}
  </PublicShell>;
}
