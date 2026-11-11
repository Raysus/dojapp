import { useEffect, useState, type FormEvent } from 'react';
import { useParams, Link } from 'react-router-dom';
import PageHeader from '../components/ui/PageHeader';
import StudentContinuityPanel from '../components/StudentContinuityPanel';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import {
  readSchoolReport,
  type SchoolReport,
} from '../services/schoolRecords.service';
import { todayInChile } from '../utils/eventFormat';
import { apiErrorMessage, requiresProcessorAgreement } from '../utils/apiError';
import {
  downloadReport,
  reportCsv,
  reportXlsx,
  type ReportCell,
} from '../utils/reportExport';
const eventLabels = {
  PAUSE: 'Pausa',
  WITHDRAWAL: 'Retiro confirmado',
  RETURN: 'Reincorporación',
};
const state = {
  ACTIVE: 'Activo',
  PAUSED: 'Pausa',
  WITHDRAWN: 'Retiro confirmado',
};
export default function SchoolReportsPage() {
  const { dojoId = '' } = useParams();
  return <ReportContent key={dojoId} dojoId={dojoId} />;
}
function ReportContent({ dojoId }: { dojoId: string }) {
  const online = useNetworkStatus(),
    today = todayInChile();
  const [from, setFrom] = useState(today.slice(0, 7) + '-01'),
    [until, setUntil] = useState(today),
    [studentId, setStudentId] = useState(''),
    [slotId, setSlotId] = useState('');
  const [data, setData] = useState<SchoolReport | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [agreement, setAgreement] = useState(false),
    [studentOptions, setStudentOptions] = useState<SchoolReport['students']>([]),
    [selected, setSelected] = useState('');
  const load = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!online || busy) return;
    setBusy(true);
    setError('');
    setAgreement(false);
    try {
      const result = await readSchoolReport(dojoId, {
          from,
          until,
          ...(studentId ? { studentId } : {}),
          ...(slotId ? { slotId } : {}),
      });
      setData(result);
      if (!studentId && !slotId) setStudentOptions(result.students);
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo consultar el informe.');
      setAgreement(requiresProcessorAgreement(e));
      setData(null);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    let live = true;
    if (online)
      readSchoolReport(dojoId, {
        from: today.slice(0, 7) + '-01',
        until: today,
      })
        .then((result) => {
          if (live) {
            setData(result);
            setStudentOptions(result.students);
            setError('');
            setAgreement(false);
          }
        })
        .catch((e) => {
          if (live) {
            setError(apiErrorMessage(e) ?? 'No se pudo consultar el informe.');
            setAgreement(requiresProcessorAgreement(e));
            setData(null);
          }
        });
    return () => {
      live = false;
    };
  }, [dojoId, online, today]);
  const summaryRows = (): ReportCell[][] => [
    [
      'Alumno',
      'Estado',
      'Listas registradas',
      'Presentes',
      'Ausentes sin justificar',
      'Justificadas',
      'Tardanzas',
      'Excluidas',
      'Asistencia %',
    ],
    ...(data?.students.map((row) => [
      row.name,
      state[row.state],
      row.recorded,
      row.present,
      row.absent,
      row.justified,
      row.late,
      row.excluded,
      row.percentage,
    ]) ?? []),
  ];
  const detailRows = (): ReportCell[][] => [
    [
      'Alumno',
      'Fecha',
      'Clase',
      'Presente',
      'Tardanza',
      'Justificada',
      'Excluida',
      'Motivo exclusión',
    ],
    ...(data?.attendance.map((row) => [
      row.name,
      row.date,
      row.className,
      row.present ? 'Sí' : 'No',
      row.late ? 'Sí' : 'No',
      row.justified ? 'Sí' : 'No',
      row.excluded ? 'Sí' : 'No',
      row.excludedReason,
    ]) ?? []),
  ];
  const eventRows = (): ReportCell[][] => [
    ['Alumno', 'Cambio', 'Inicio', 'Término', 'Motivo', 'Retirada desde'],
    ...(data?.events.map((row) => [
      row.name,
      eventLabels[row.kind],
      row.startDate,
      row.endDate,
      row.reason,
      row.cancelledFrom,
    ]) ?? []),
  ];
  const exportFile = (excel: boolean) => {
    if (!data) return;
    const name = `informe-${data.from}-${data.until}`;
    if (excel)
      downloadReport(
        reportXlsx([
          { name: 'Asistencia', rows: summaryRows() },
          { name: 'Listas', rows: detailRows() },
          { name: 'Continuidad', rows: eventRows() },
        ]),
        name + '.xlsx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
    else
      downloadReport(
        reportCsv(summaryRows()),
        name + '.csv',
        'text/csv;charset=utf-8',
      );
  };
  const selectedStudent = data?.students.find(
    (row) => row.studentId === selected,
  );
  return (
    <div className="stack">
      <PageHeader
        title="Reportes y continuidad"
        subtitle="Consulta listas registradas, ausencias, pausas, retiros y reincorporaciones."
        back={{ to: '/funciones', label: 'Mis funciones' }}
      />
      {!online ? (
        <p role="status" className="alert">
          Necesitas conexión para consultar datos actuales.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="alert error">
          {error}
          {agreement && <> <Link className="link" to="/acuerdo-dojo">Revisar acuerdo</Link></>}
        </p>
      ) : null}
      <form className="card stack" onSubmit={(event) => void load(event)}>
        <h2>Período y filtros</h2>
        <div className="formGrid">
          <label className="fieldLabel">
            Desde
            <input
              className="input"
              type="date"
              required
              max={until}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className="fieldLabel">
            Hasta
            <input
              className="input"
              type="date"
              required
              min={from}
              max={today}
              value={until}
              onChange={(e) => setUntil(e.target.value)}
            />
          </label>
        </div>
        <label className="fieldLabel">
          Alumno
          <select
            className="input"
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
          >
            <option value="">Todos los alumnos</option>
            {studentOptions.map((row) => (
              <option key={row.studentId} value={row.studentId}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
        <label className="fieldLabel">
          Grupo
          <select
            className="input"
            value={slotId}
            onChange={(e) => setSlotId(e.target.value)}
          >
            <option value="">Todos los grupos y listas del día</option>
            {data?.slots?.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name ?? 'Clase'}
              </option>
            ))}
          </select>
        </label>
        <button className="button" disabled={busy || !online} type="submit">
          {busy ? 'Consultando…' : 'Consultar informe'}
        </button>
      </form>
      {data ? (
        <>
          <section className="card stack">
            <h2>
              {data.dojo.name} · {data.from} al {data.until}
            </h2>
            <p>
              {data.summary.present} presencias · {data.summary.absent}{' '}
              ausencias sin justificar · {data.summary.justified} ausencias
              justificadas.
            </p>
            <p>
              {data.summary.withoutRecords} alumnos sin listas registradas en el
              período. Esto no acredita una falta ni un retiro.
            </p>
            <div className="actionBar">
              <button
                className="button secondary"
                type="button"
                onClick={() => exportFile(true)}
              >
                Descargar Excel
              </button>
              <button
                className="button ghost"
                type="button"
                onClick={() => exportFile(false)}
              >
                Descargar resumen CSV
              </button>
              <button
                className="button ghost"
                type="button"
                onClick={() =>
                  downloadReport(
                    reportCsv(detailRows()),
                    `listas-${data.from}-${data.until}.csv`,
                    'text/csv;charset=utf-8',
                  )
                }
              >
                Descargar listas CSV
              </button>
            </div>
            <details>
              <summary>Criterios del informe</summary>
              <p>{data.criteria}</p>
            </details>
          </section>
          <section className="card stack">
            <h2>Asistencia por alumno</h2>
            <div className="tableWrap">
              <table className="dataTable">
                <thead>
                  <tr>
                    <th>Alumno</th>
                    <th>Estado</th>
                    <th>Listas</th>
                    <th>Presentes</th>
                    <th>Ausentes</th>
                    <th>Justificadas</th>
                    <th>Tardanzas</th>
                    <th>Asistencia</th>
                  </tr>
                </thead>
                <tbody>
                  {data.students.map((row) => (
                    <tr key={row.studentId}>
                      <td data-label="Alumno">
                        <button
                          className="button ghost small"
                          type="button"
                          onClick={() => setSelected(row.studentId)}
                        >
                          {row.name}
                        </button>
                      </td>
                      <td data-label="Estado">{state[row.state]}</td>
                      <td data-label="Listas">{row.recorded}</td>
                      <td data-label="Presentes">{row.present}</td>
                      <td data-label="Ausentes">{row.absent}</td>
                      <td data-label="Justificadas">{row.justified}</td>
                      <td data-label="Tardanzas">{row.late}</td>
                      <td data-label="Asistencia">
                        {row.percentage === null
                          ? 'Sin datos'
                          : row.percentage + '%'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="card stack">
            <h2>Continuidad y retiros confirmados</h2>
            <p>
              {data.summary.withdrawals} retiros informados ·{' '}
              {data.summary.returns} reincorporaciones · {data.summary.paused}{' '}
              alumnos en pausa al cierre.
            </p>
            <p>
              Tasa de retiro de la cohorte inicial:{' '}
              {data.summary.withdrawalRate === null
                ? 'Sin cohorte inicial disponible'
                : `${data.summary.withdrawalRate}% (${data.summary.cohortWithdrawals} de ${data.summary.cohortAtStart})`}
              . Se calcula según las fechas de matrícula registradas.
            </p>
            <button
              className="button ghost"
              type="button"
              onClick={() =>
                downloadReport(
                  reportCsv(eventRows()),
                  `continuidad-${data.from}-${data.until}.csv`,
                  'text/csv;charset=utf-8',
                )
              }
            >
              Descargar continuidad CSV
            </button>
            {data.events.length ? (
              <ul className="content-list">
                {data.events.map((event) => (
                  <li key={event.id}>
                    <strong>{event.name}</strong> · {eventLabels[event.kind]} ·{' '}
                    {event.startDate}
                    <p>{event.reason}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Sin cambios confirmados en este período.</p>
            )}
          </section>
          {selectedStudent ? (
            <StudentContinuityPanel
              key={selectedStudent.studentId}
              dojoId={dojoId}
              studentId={selectedStudent.studentId}
              name={selectedStudent.name}
              canManage={data.canManage}
            />
          ) : null}
          <Link to="/funciones">Volver a mis funciones</Link>
        </>
      ) : !error && online ? (
        <p>Cargando informe…</p>
      ) : null}
    </div>
  );
}
