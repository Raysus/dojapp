import { useCallback, useState } from 'react';
import { useParams } from 'react-router-dom';
import LoadingCard from '../components/ui/LoadingCard';
import PageHeader from '../components/ui/PageHeader';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { schoolBack } from '../platform/routes';
import { listScheduledReports, toggleReportSchedule, type ReportCadence } from '../services/schoolManagementTools.service';
import { apiErrorMessage } from '../utils/apiError';
import { formatEventDay } from '../utils/eventFormat';

const cadenceLabels = { WEEKLY: 'Semanal', MONTHLY: 'Mensual' } as const;

export default function ScheduledReportsPage() {
  const { dojoId = '' } = useParams();
  return <ScheduledReports key={dojoId} dojoId={dojoId} />;
}

function ScheduledReports({ dojoId }: { dojoId: string }) {
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(() => listScheduledReports(dojoId), [dojoId]);
  const board = useAsyncResource(load, !!dojoId, revision);
  const reload = () => setRevision(value => value + 1);

  async function toggle(cadence: ReportCadence, enabled: boolean) {
    setPending(true);
    setError('');
    setNotice('');
    try {
      await toggleReportSchedule(dojoId, cadence, enabled);
      setNotice(enabled ? 'Informe activado.' : 'Programación desactivada.');
      reload();
    } catch (reason) {
      setError(apiErrorMessage(reason) ?? 'No se pudo guardar la programación.');
    } finally {
      setPending(false);
    }
  }

  return <div className="screen stack">
    <PageHeader title="Informes programados" subtitle="Consulta los resúmenes de clases, asistencia e inscripciones de la escuela."
      back={schoolBack(dojoId)} action={<button className="button secondary" type="button" disabled={pending || board.loading} onClick={reload}>Actualizar informes</button>} />
    {notice && <p role="status">{notice}</p>}
    {(error || board.error) && <p className="alert error" role="alert">{error || apiErrorMessage(board.error) || 'No se pudieron consultar los informes.'}</p>}
    {board.loading && <LoadingCard message="Consultando informes…" />}
    {board.data && <>
      <section className="card stack">
        <h2>Frecuencia</h2>
        <p>El semanal cubre de lunes a domingo. El mensual cubre el mes calendario. Puedes activar ambos y ver el primer informe al terminar el período actual.</p>
        {(['WEEKLY', 'MONTHLY'] as const).map(cadence => {
          const schedule = board.data?.schedules.find(row => row.cadence === cadence);
          return <div className="stack" key={cadence}>
            <label><input type="checkbox" checked={Boolean(schedule)} disabled={pending} onChange={event => void toggle(cadence, event.target.checked)} /> Informe {cadenceLabels[cadence].toLowerCase()}</label>
            {schedule && <p>Próxima generación desde el <time dateTime={schedule.nextDueOn}>{formatEventDay(schedule.nextDueOn)}</time>.</p>}
          </div>;
        })}
      </section>
      <section className="stack">
        <h2>Historial de informes</h2>
        {board.data.reports.length === 0 && <p>Aún no hay informes generados.</p>}
        {board.data.reports.length === 60 && <p>Se muestran los 60 informes más recientes.</p>}
        {board.data.reports.map(report => <details className="card" key={`${report.cadence}:${report.from}`}>
          <summary><strong>{cadenceLabels[report.cadence]}</strong> · {report.from} al {report.until}</summary>
          <dl>
            <dt>Presencias registradas, incluidos atrasos</dt><dd>{report.present}</dd>
            <dt>Ausencias registradas, incluidas las justificadas</dt><dd>{report.absent}</dd>
            <dt>Listas con cierre guardado</dt><dd>{report.closedClasses}</dd>
            <dt>Solicitudes de inscripción con correo confirmado</dt><dd>{report.applications}</dd>
            <dt>Inscripciones aprobadas</dt><dd>{report.enrollments}</dd>
          </dl>
        </details>)}
      </section>
    </>}
  </div>;
}
