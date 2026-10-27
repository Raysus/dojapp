import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import PageHeader from '../components/ui/PageHeader';
import {
  getFunctionAudit,
  type FunctionAudit,
} from '../services/schoolFunctions.service';
import { todayInChile } from '../utils/eventFormat';
import { apiErrorMessage } from '../utils/apiError';
import { money } from '../services/family-operations.service';
import { downloadReport, reportXlsx } from '../utils/reportExport';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
export default function FunctionReviewPage() {
  const { dojoId = '' } = useParams(),
    today = todayInChile(),
    online = useNetworkStatus();
  const [from, setFrom] = useState(today.slice(0, 7) + '-01'),
    [until, setUntil] = useState(today),
    [data, setData] = useState<FunctionAudit | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    if (online)
      getFunctionAudit(dojoId, today.slice(0, 7) + '-01', today)
        .then((result) => {
          if (live) setData(result);
        })
        .catch((e) => {
          if (live)
            setError(apiErrorMessage(e) ?? 'No se pudo consultar la revisión.');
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
    try {
      setData(await getFunctionAudit(dojoId, from, until));
    } catch (e) {
      setError(apiErrorMessage(e) ?? 'No se pudo consultar la revisión.');
    } finally {
      setBusy(false);
    }
  };
  const exportFile = () => {
    if (data)
      downloadReport(
        reportXlsx([
          {
            name: 'Caja',
            rows: [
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
              ['Fecha', 'Registro', 'Acción', 'Detalle'],
              ...data.activity.map((row) => [
                row.createdAt,
                row.entity,
                row.action,
                row.summary,
              ]),
            ],
          },
        ]),
        `revision-${data.from}-${data.until}.xlsx`,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
  };
  return (
    <div className="stack">
      <PageHeader
        title="Revisión de caja y actividad"
        subtitle="Consulta administrativa de la escuela. Los movimientos no acreditan por sí solos un depósito bancario."
        back={{ to: '/funciones', label: 'Mis funciones' }}
      />
      {error ? (
        <p role="alert" className="alert error">
          {error}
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
                      {new Date(row.createdAt).toLocaleString('es-CL', {
                        timeZone: 'America/Santiago',
                      })}
                    </time>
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
