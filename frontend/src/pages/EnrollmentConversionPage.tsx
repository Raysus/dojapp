import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PageHeader from '../components/ui/PageHeader';
import LoadingCard from '../components/ui/LoadingCard';
import TrialAttendanceControl from '../components/TrialAttendanceControl';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { ENROLLMENT_STAGES } from '../platform/enrollmentStage';
import { getConversion } from '../services/schoolDay.service';
import { apiErrorMessage } from '../utils/apiError';
import { formatEventDay, todayInChile } from '../utils/eventFormat';

export default function EnrollmentConversionPage() {
  const { dojoId = '' } = useParams();
  const today = todayInChile();
  const [dates, setDates] = useState({ from: today.slice(0, 7) + '-01', until: today });
  const [period, setPeriod] = useState(dates);
  const [revision, setRevision] = useState(0);
  const load = useCallback(() => getConversion(dojoId, period.from, period.until), [dojoId, period]);
  const { data, error, loading } = useAsyncResource(load, !!dojoId, revision);
  const enrollments = `/dojos/${dojoId}/inscripciones`;

  return <div className="screen stack">
    <PageHeader title="Conversión de inscripciones"
      subtitle="Sigue las solicitudes desde el primer registro hasta la matrícula."
      back={{ to: enrollments, label: 'Inscripciones' }} />
    <form className="card stack" onSubmit={event => {
      event.preventDefault();
      setPeriod(dates);
      setRevision(value => value + 1);
    }}>
      <div className="formGrid">
        <label className="fieldLabel">Solicitudes desde
          <input className="input" type="date" required value={dates.from}
            onChange={event => setDates({ ...dates, from: event.target.value })} />
        </label>
        <label className="fieldLabel">Hasta
          <input className="input" type="date" required min={dates.from} value={dates.until}
            onChange={event => setDates({ ...dates, until: event.target.value })} />
        </label>
      </div>
      <button className="button" type="submit">Consultar período</button>
    </form>
    {loading && <LoadingCard message="Consultando inscripciones…" />}
    {error && <p className="alert error" role="alert">{apiErrorMessage(error) ?? 'No se pudo cargar la conversión.'}</p>}
    {data && <>
      <dl className="formGrid">
        {([
          ['Solicitudes recibidas', data.received],
          ['Correo verificado', data.verified],
          ['Prueba reservada', data.booked],
          ['Asistieron a la prueba', data.attended],
          ['Matrículas aprobadas', data.enrolled],
          ['Conversión a matrícula', data.received ? new Intl.NumberFormat('es-CL', {
            style: 'percent', maximumFractionDigits: 1,
          }).format(data.enrolled / data.received) : '—'],
        ] as const).map(([label, value]) => <div className="card" key={label}><dt>{label}</dt><dd><strong>{value}</strong></dd></div>)}
      </dl>
      <p className="muted">El período corresponde a la fecha de ingreso de la solicitud. Una matrícula puede aprobarse sin clase de prueba.</p>
      <h2>Pendientes de seguimiento</h2>
      {!data.followUp.length && <p>No hay solicitudes pendientes en este período.</p>}
      {data.more && <p>Se muestran los primeros 100 pendientes. Acota las fechas para ver los demás.</p>}
      {data.followUp.map(row => <article className="card stack" key={row.id}>
        <h3>{row.studentName}</h3>
        <p>{row.status === 'PENDING_EMAIL' ? 'Falta verificar el correo' : ENROLLMENT_STAGES[row.reviewStage as keyof typeof ENROLLMENT_STAGES] ?? 'Pendiente de revisión'}</p>
        {(row.trialAttendanceOn ?? row.trialDate) && <p>Prueba · {formatEventDay((row.trialAttendanceOn ?? row.trialDate)!)}</p>}
        {row.status === 'PENDING_REVIEW' && <TrialAttendanceControl dojoId={dojoId} id={row.id}
          day={row.trialAttendanceOn ?? row.trialDate} status={row.trialAttendance}
          onSaved={() => setRevision(value => value + 1)} />}
        <Link className="button secondary" to={`${enrollments}?solicitud=${encodeURIComponent(row.id)}`}>Abrir solicitud</Link>
      </article>)}
    </>}
  </div>;
}
