import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import PageHeader from '../components/ui/PageHeader';
import LoadingCard from '../components/ui/LoadingCard';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { listPendingAttendanceDrafts } from '../platform/attendanceDraft';
import { listClosureDrafts } from '../platform/classClosureDraft';
import { listExamDrafts } from '../platform/examOffline';
import { schoolBack } from '../platform/routes';
import { getSchoolDay } from '../services/schoolDay.service';
import { apiErrorMessage } from '../utils/apiError';
import { formatEventWhen, todayInChile } from '../utils/eventFormat';

export default function SchoolDayPage() {
  const { dojoId = '' } = useParams();
  const actorId = useAuth().user?.sub ?? '';
  const [date, setDate] = useState(todayInChile);
  const [revision, setRevision] = useState(0);
  const load = useCallback(() => getSchoolDay(dojoId, date), [dojoId, date]);
  const loadDrafts = useCallback(async () => {
    const [attendance, closures, exams] = await Promise.all([
      listPendingAttendanceDrafts(dojoId),
      listClosureDrafts(actorId),
      listExamDrafts(actorId, dojoId),
    ]);
    return {
      attendance: attendance.filter(item => item.date === date),
      closures: closures.filter(item => item.dojoId === dojoId && item.input.date === date),
      exams: exams.filter(item => item.savedAt && Number.isFinite(Date.parse(item.savedAt)) &&
        todayInChile(new Date(item.savedAt)) === date),
    };
  }, [dojoId, date, actorId]);
  const { data, loading, error } = useAsyncResource(load, !!dojoId && !!date, revision);
  const drafts = useAsyncResource(loadDrafts, !!dojoId && !!actorId && !!date, revision);
  const attendancePath = (day: string, slot?: string) =>
    `/dojos/${dojoId}/attendance?${new URLSearchParams({ date: day, slot: slot ?? 'general' })}`;

  return <div className="screen stack">
    <PageHeader title="Cierre de jornada" subtitle="Revisa las listas y borradores del día y prepara la próxima clase."
      back={schoolBack(dojoId)} />
    <div className="card formGrid">
      <label className="fieldLabel">Fecha
        <input className="input" type="date" value={date} max={todayInChile()}
          onChange={event => setDate(event.target.value)} />
      </label>
      <button className="button secondary" type="button" disabled={!date}
        onClick={() => setRevision(value => value + 1)}>Actualizar jornada</button>
    </div>
    <section className="stack">
      <h2>Asistencia y cierres del día</h2>
      {loading && <LoadingCard message="Consultando jornada…" />}
      {error && <p className="alert error" role="alert">{apiErrorMessage(error) ?? 'No se pudo consultar la jornada.'}</p>}
      {data && <>
        {!data.classes.length && <p>No hay clases programadas para esta fecha.</p>}
        {data.classes.map(row => <article className="card stack" key={row.id}>
          <h3>{row.startTime} · {row.name}</h3>
          {row.cancelled ? <p>Clase suspendida</p> : row.upcoming ? <>
            <p>Clase por realizar</p>
            <Link to={attendancePath(date, row.id)}>Abrir preparación de la clase</Link>
          </> : <>
            <p>{row.missing > 0 ? `${row.missing} por registrar · ${row.saved} registrados`
              : row.saved ? `Lista completa · ${row.saved} registrados` : 'Sin alumnos en la lista'}</p>
            <p>{row.closed ? 'Cierre guardado' : 'Cierre pendiente'}</p>
            <Link to={attendancePath(date, row.id)}>Abrir asistencia y cierre</Link>
          </>}
        </article>)}
        {(!data.classes.length || !!data.generalRecords || data.generalClosed) && <article className="card stack">
          <h3>Lista general</h3>
          <p>{data.generalRecords} registros · {data.generalClosed ? 'Cierre guardado' : 'Cierre pendiente'}</p>
          <Link to={attendancePath(date)}>Abrir lista general y cierre</Link>
        </article>}
      </>}
    </section>
    <section className="card stack">
      <h2>Borradores de este dispositivo</h2>
      {drafts.error && <p role="alert">No se pudieron leer los borradores guardados.</p>}
      {drafts.loading && <p role="status">Consultando borradores…</p>}
      {drafts.data && <p>Asistencias pendientes: {drafts.data.attendance.length} · Cierres pendientes: {drafts.data.closures.length} · Exámenes en borrador: {drafts.data.exams.length}</p>}
      <Link to="/sincronizacion">Abrir Centro de sincronización</Link>
    </section>
    {data && <section className="card stack">
      <h2>Próxima clase de la escuela</h2>
      {data.next ? <>
        <p>{data.next.name} · {formatEventWhen(data.next.date, data.next.startTime)}</p>
        <p>{data.next.planTitle ? `Plan asignado: ${data.next.planTitle}` : 'Falta asignar un plan de clase.'}</p>
        <Link to={attendancePath(data.next.date, data.next.id)}>Abrir preparación de la clase</Link>
      </> : <p>No hay una próxima clase en el horario.</p>}
    </section>}
  </div>;
}
