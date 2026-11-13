import { useCallback, useState } from 'react';
import { formatClp } from '../brand';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { getFinanceForecast, type FinanceScope, type ForecastAmounts } from '../services/finance.service';
import { apiErrorMessage } from '../utils/apiError';
import { formatEventDay } from '../utils/eventFormat';

function PendingAmounts({ amounts }: { amounts: ForecastAmounts }) {
  return <span>Por cobrar {formatClp(amounts.incomeCents)} · Por pagar {formatClp(amounts.expenseCents)}</span>;
}

export default function CashForecast({ dojoId, scope, revision }: { dojoId: string; scope: FinanceScope; revision: number }) {
  const [retry, setRetry] = useState(0);
  const load = useCallback(() => getFinanceForecast(dojoId, scope), [dojoId, scope]);
  const { data, loading, error } = useAsyncResource(load, !!dojoId, `${revision}:${retry}`);
  return <section className="card stack" aria-labelledby="cash-forecast-title">
    <h2 id="cash-forecast-title">Proyección de caja a 30 días</h2>
    {loading && <p role="status">Calculando proyección…</p>}
    {error && <div className="alert error" role="alert">
      <p>{apiErrorMessage(error) ?? 'No se pudo cargar la proyección.'}</p>
      <button className="button secondary" type="button" onClick={() => setRetry(value => value + 1)}>Reintentar proyección</button>
    </div>}
    {data && <>
      <p>Del {formatEventDay(data.from)} al {formatEventDay(data.until)} · {data.scope === 'organization' ? 'Sedes autorizadas' : 'Esta sede'}</p>
      <p className="muted">Usa cobros y gastos pendientes ya registrados en caja. El flujo previsto es la diferencia entre ambos.</p>
      <div className="cashBalance-split cashForecast-totals">
        <div><span>Por cobrar</span><b>{formatClp(data.scheduled.incomeCents)}</b></div>
        <div><span>Por pagar</span><b>{formatClp(data.scheduled.expenseCents)}</b></div>
        <div><span>Flujo previsto</span><b>{formatClp(data.scheduled.netCents)}</b></div>
      </div>
      {!data.days.length && <p>No hay vencimientos registrados para este período.</p>}
      {data.days.length > 0 && <details>
        <summary>Ver vencimientos por día</summary>
        <ul className="stack">
          {data.days.map(day => <li key={day.date}>
            <strong><time dateTime={day.date}>{formatEventDay(day.date)}</time></strong>{' · '}<PendingAmounts amounts={day} />
          </li>)}
        </ul>
      </details>}
      <dl>
        <dt>Vencidos</dt><dd><PendingAmounts amounts={data.overdue} /></dd>
        <dt>Sin fecha de vencimiento</dt><dd><PendingAmounts amounts={data.undated} /></dd>
      </dl>
    </>}
  </section>;
}
