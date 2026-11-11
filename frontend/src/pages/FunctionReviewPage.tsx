import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import PageHeader from '../components/ui/PageHeader';
import {
  getFunctionAudit,
  type FunctionAudit,
} from '../services/schoolFunctions.service';
import { todayInChile } from '../utils/eventFormat';
import { apiErrorMessage, requiresProcessorAgreement } from '../utils/apiError';
import { money } from '../services/family-operations.service';
import { downloadReport, reportXlsx } from '../utils/reportExport';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
const activityDate = (value: string) => new Date(value).toLocaleString('es-CL', {
  timeZone: 'America/Santiago',
});
export default function FunctionReviewPage() {
  const { dojoId = '' } = useParams();
  return <ReviewContent key={dojoId} dojoId={dojoId} />;
}
function ReviewContent({ dojoId }: { dojoId: string }) {
  const today = todayInChile(),
    online = useNetworkStatus();
  const [from, setFrom] = useState(today.slice(0, 7) + '-01'),
    [until, setUntil] = useState(today),
    [data, setData] = useState<FunctionAudit | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [agreement, setAgreement] = useState(false);
  useEffect(() => {
    let live = true;
    if (online)
      getFunctionAudit(dojoId, today.slice(0, 7) + '-01', today)
        .then((result) => {
          if (live) {
            setData(result);
            setError('');
            setAgreement(false);
          }
        })
        .catch((e) => {
          if (live) {
            setError(apiErrorMessage(e) ?? 'No se pudo consultar la revisión.');
            setAgreement(requiresProcessorAgreement(e));
            setData(null);
          }
        });
    return () => {
      live = false;
    };
  }, [dojoId, today, online]);
  const load = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !online) return;
    setBusy(true);
    setError('');
    setAgreement(false);
    try {
      setData(await getFunctionAudit(dojoId, from, until));
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo consultar la revisión.');
      setAgreement(requiresProcessorAgreement(e));
      setData(null);
    } finally {
      setBusy(false);
    }
  };
  const exportFile = () => {
    if (data) {
      const school = data.dojoName ?? 'Escuela';
      const fileSchool = school.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'escuela';
      downloadReport(
        reportXlsx([
          {
            name: 'Caja',
            rows: [
              ['Escuela', school],
              ['Fecha', 'Concepto', 'Tipo', 'Categoría', 'Estado', 'Monto CLP'],
              ...data.movements.map((row) => [
                row.occurredOn.slice(0, 10),
                row.title,
                row.kind,
                row.category,
                row.status,
                row.amountCents,
              ]),
            ],
          },
          {
            name: 'Actividad',
            rows: [
              ['Escuela', school],
              ['Fecha (Chile)', 'Autor', 'Registro', 'Acción', 'Detalle'],
              ...data.activity.map((row) => [
                activityDate(row.createdAt),
                row.actorName ?? '—',
                row.entity,
                row.action,
                row.summary,
              ]),
            ],
          },
        ]),
        `revision-${fileSchool}-${data.from}-${data.until}.xlsx`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
    }
  };
  return (
    <div className="stack">
      <PageHeader
        title={data?.dojoName ? `Revisión de caja y actividad · ${data.dojoName}` : 'Revisión de caja y actividad'}
        subtitle="Consulta administrativa de la escuela. Los movimientos no acreditan por sí solos un depósito bancario."
        back={{ to: '/funciones', label: 'Mis funciones' }}
      />
      {error ? (
        <p role="alert" className="alert error">
          {error}
          {agreement && <> <Link className="link" to="/acuerdo-dojo">Revisar acuerdo</Link></>}
        </p>
      ) : null}
      {!online ? (
        <p role="status">Necesitas conexión para consultar datos actuales.</p>
      ) : null}
      <form className="card stack" onSubmit={(event) => void load(event)}>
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
        <button className="button" disabled={busy || !online}>
          Consultar revisión
        </button>
      </form>
      {data ? (
        <>
          <section className="card stack">
            <h2>Movimientos de caja</h2>
            <p>
              {data.from} al {data.until} · {data.movements.length} movimientos.
            </p>
            {data.truncated ? (
              <p className="alert">
                La consulta supera el límite de 2.000 movimientos o 1.000
                cambios. Reduce el período para obtener el detalle completo.
              </p>
            ) : null}
            <button
              className="button secondary"
              type="button"
              onClick={exportFile}
            >
              Descargar Excel de esta consulta
            </button>
            <div className="tableWrap">
              <table className="dataTable">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Concepto</th>
                    <th>Tipo</th>
                    <th>Estado</th>
                    <th>Monto</th>
                  </tr>
                </thead>
                <tbody>
                  {data.movements.map((row) => (
                    <tr key={row.id}>
                      <td data-label="Fecha">{row.occurredOn.slice(0, 10)}</td>
                      <td data-label="Concepto">{row.title}</td>
                      <td data-label="Tipo">
                        {row.kind === 'INCOME'
                          ? 'Ingreso'
                          : row.kind === 'EXPENSE'
                            ? 'Gasto'
                            : row.kind}
                      </td>
                      <td data-label="Estado">
                        {row.status === 'PAID'
                          ? 'Pagado'
                          : row.status === 'PENDING'
                            ? 'Pendiente'
                            : row.status === 'CANCELLED'
                              ? 'Anulado'
                              : row.status}
                      </td>
                      <td data-label="Monto">{money(row.amountCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data.movements.length ? (
              <p>Sin movimientos en este período.</p>
            ) : null}
          </section>
          <section className="card stack">
            <h2>Actividad administrativa</h2>
            {data.activity.length ? (
              <ul className="content-list">
                {data.activity.map((row) => (
                  <li key={row.id}>
                    <time>
                      {activityDate(row.createdAt)}
                    </time>
                    {row.actorName && <p className="muted">Autor · {row.actorName}</p>}
                    <p>{row.summary}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Sin cambios administrativos en este período.</p>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
