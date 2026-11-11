import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import LoadingCard from '../components/ui/LoadingCard';
import PageHeader from '../components/ui/PageHeader';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { professorDojoPath } from '../platform/routes';
import { configureEventRegistrations, eventRegistrationPath, getEventRegistrations, recordEventAttendance, type EventRegistrationStaffView } from '../services/eventRegistration.service';
import { apiErrorMessage } from '../utils/apiError';

export default function ManageEventRegistrationPage() {
  const { dojoId = '', eventId = '' } = useParams();
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');
  const load = useCallback(() => getEventRegistrations(dojoId, eventId), [dojoId, eventId]);
  const { data, loading, error } = useAsyncResource(load, !!dojoId && !!eventId, revision);
  return <div className="screen stack">
    <PageHeader title={data?.title ?? 'Inscripciones al evento'}
      back={{ to: `${professorDojoPath(dojoId)}/eventos`, label: 'Eventos' }} />
    {loading && <LoadingCard message="Consultando inscripciones…" />}
    {error && <p className="alert error" role="alert">{apiErrorMessage(error) ?? 'No se pudieron consultar las inscripciones.'}</p>}
    {notice && <p role="status">{notice}</p>}
    {data && <RegistrationSettings key={`${dojoId}:${eventId}`} dojoId={dojoId} eventId={eventId} data={data}
      onSaved={message => { setNotice(message); setRevision(value => value + 1); }} />}
  </div>;
}

function RegistrationSettings({ dojoId, eventId, data, onSaved }: {
  dojoId: string; eventId: string; data: EventRegistrationStaffView; onSaved: (message: string) => void;
}) {
  const [capacity, setCapacity] = useState(String(data.capacity ?? 20));
  const [open, setOpen] = useState(data.accepting);
  const [attendance, setAttendance] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const link = eventRegistrationPath(eventId);

  async function change(action: () => Promise<string>) {
    setError('');
    setBusy(true);
    try {
      onSaved(await action());
    } catch (cause) {
      setError(apiErrorMessage(cause) ?? 'No se pudo guardar el cambio.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    {error && <p className="alert error" role="alert">{error}</p>}
    <form className="card stack" onSubmit={event => {
      event.preventDefault();
      void change(async () => {
        await configureEventRegistrations(dojoId, eventId, Number(capacity), open);
        return 'Configuración guardada.';
      });
    }}>
      <h2>Cupos e inscripción</h2>
      <p>Al guardar, el enlace muestra los datos del evento. Pueden inscribirse los alumnos adultos y apoderados de esta escuela.</p>
      <label className="fieldLabel">Cupos
        <input className="input" type="number" min="1" max="500" required value={capacity} disabled={busy}
          onChange={event => setCapacity(event.target.value)} />
      </label>
      <label><input type="checkbox" checked={open} disabled={busy}
        onChange={event => setOpen(event.target.checked)} /> Recibir inscripciones</label>
      <button className="button" type="submit" disabled={busy}>Guardar cupos e inscripción</button>
    </form>
    {data.capacity !== null && <section className="card stack">
      <h2>Enlace para compartir</h2>
      <p>{data.open ? 'Recibiendo inscripciones' : 'Inscripciones cerradas'}</p>
      <Link to={link}>Abrir inscripción</Link>
      <button className="button secondary" type="button" onClick={() => {
        void navigator.clipboard.writeText(new URL(link, window.location.origin).href)
          .then(() => setCopied(true), () => setError('Abre la inscripción y copia la dirección del navegador.'));
      }}>Copiar enlace</button>
      {copied && <p role="status">Enlace copiado.</p>}
    </section>}
    <section className="card stack">
      <h2>Participantes</h2>
      {!data.registrations.length && <p>Todavía no hay inscripciones.</p>}
      {data.canRecord && !!data.registrations.length && <p>Marca a quienes asistieron para añadir la actividad a su libreta de budo.</p>}
      <ul className="stack">
        {data.registrations.map(row => <li key={row.id}>
          {data.canRecord && row.status === 'CONFIRMED' && !row.attendedAt ? <label>
            <input type="checkbox" disabled={busy} checked={attendance.includes(row.id)}
              onChange={event => setAttendance(ids => event.target.checked ? [...ids, row.id] : ids.filter(id => id !== row.id))} />
            {' '}{row.student.name} · Confirmado
          </label> : <span>{row.student.name} · {row.attendedAt ? 'En la libreta de budo' : row.status === 'CONFIRMED' ? 'Confirmado' : 'En espera'}</span>}
        </li>)}
      </ul>
      {data.canRecord && !!data.registrations.length && <button className="button" type="button" disabled={busy || !attendance.length}
        onClick={() => void change(async () => {
          const result = await recordEventAttendance(dojoId, eventId, attendance);
          return result.recorded ? `Se registró la actividad para ${result.recorded} asistentes.` : 'Los asistentes ya estaban registrados.';
        })}>Registrar asistentes en la libreta</button>}
    </section>
  </>;
}
