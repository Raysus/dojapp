import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PageHeader from '../components/ui/PageHeader';
import {
  getFunctionCalendar,
  type FunctionCalendar,
} from '../services/schoolFunctions.service';
import { apiErrorMessage, requiresProcessorAgreement } from '../utils/apiError';
const weekdays = [
  '',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];
export default function FunctionCalendarPage() {
  const { dojoId = '' } = useParams();
  return <CalendarContent key={dojoId} dojoId={dojoId} />;
}
function CalendarContent({ dojoId }: { dojoId: string }) {
  const [data, setData] = useState<FunctionCalendar | null>(null),
    [error, setError] = useState(''),
    [agreement, setAgreement] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    getFunctionCalendar(dojoId)
      .then((result) => {
        if (live) {
          setData(result);
          setError('');
          setAgreement(false);
        }
      })
      .catch((e) => {
        if (live) {
          setError(apiErrorMessage(e) ?? 'No se pudo consultar el calendario.');
          setAgreement(requiresProcessorAgreement(e));
          setData(null);
        }
      });
    return () => {
      live = false;
    };
  }, [dojoId, retry]);
  return (
    <div className="stack">
      <PageHeader
        title={data?.dojoName ? `Calendario y equipo · ${data.dojoName}` : 'Calendario y equipo'}
        subtitle="Consulta de horarios, cambios y equipo de la escuela asignada."
        back={{ to: '/funciones', label: 'Mis funciones' }}
      />
      {error ? (
        <p role="alert" className="alert error">
          {error}
          {agreement && <> <Link className="link" to="/acuerdo-dojo">Revisar acuerdo</Link></>}
        </p>
      ) : null}
      <button
        className="button ghost"
        type="button"
        onClick={() => setRetry((n) => n + 1)}
      >
        Actualizar calendario
      </button>
      {data ? (
        <>
          <section className="card stack">
            <h2>Horario habitual</h2>
            {data.slots.length ? (
              <ul className="content-list">
                {data.slots.map((row) => (
                  <li key={row.id}>
                    <strong>{row.name ?? 'Clase'}</strong> ·{' '}
                    {weekdays[row.weekday]} · {row.startTime}
                    {row.endTime ? ` a ${row.endTime}` : ''}
                  </li>
                ))}
              </ul>
            ) : (
              <p>Sin clases configuradas.</p>
            )}
          </section>
          <section className="card stack">
            <h2>Cambios en los próximos 12 meses</h2>
            <p>
              Las vacaciones y recesos se muestran en cada fecha afectada. El
              responsable y sus instructores administran los cambios desde el
              horario.
            </p>
            {data.changes.length ? (
              <ul className="content-list">
                {data.changes.map((row) => {
                  const slot = data.slots.find(item => item.id === row.slotId);
                  const start = row.startTime ?? slot?.startTime;
                  const end = row.endTime ?? slot?.endTime;
                  return (
                  <li key={row.id}>
                    <strong>{row.date}</strong> ·{' '}
                    {slot?.name ?? 'Toda la escuela'}{' '}
                    ·{' '}
                    {row.status === 'CANCELLED'
                      ? 'Suspendida'
                      : 'Cambio de clase'}
                    {row.status !== 'CANCELLED' && start ? ` · ${start}${end ? ` a ${end}` : ''}` : ''}
                    {row.status !== 'CANCELLED' && row.replacementName ? ` · Reemplazo: ${row.replacementName}` : ''}
                    <p>{row.note}</p>
                  </li>
                )})}
              </ul>
            ) : (
              <p>Sin cambios programados.</p>
            )}
          </section>
          <section className="card stack">
            <h2>Equipo docente</h2>
            <ul className="content-list">
              {data.team.map((row) => (
                <li key={row.id}>
                  {row.name} ·{' '}
                  {row.role === 'PROFESSOR' ? 'Responsable' : 'Instructor'}
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : !error ? (
        <p>Cargando calendario…</p>
      ) : null}
    </div>
  );
}
