import { formatClp } from '../brand';
import type { MyFee } from '../services/fees.service';
import PayDueButton from './PayDueButton';

function formatDay(value: string) {
  return new Date(`${value}T12:00:00.000Z`).toLocaleDateString('es-CL', {
    day: 'numeric',
    month: 'short',
  });
}

export default function MyFeeCard({ fee, title }: { fee: MyFee; title: string }) {
  const amount = fee.amountCents ?? 0;
  return (
    <div className="card stack">
      <h3>{title}</h3>
      <div className="cashMove-main">
        <span className="cashMove-title">{amount ? `${formatClp(amount)} al mes` : 'Sin cobro'}</span>
        <span className="muted cashMove-meta">
          {[fee.plan?.name, fee.agreement ? `${fee.agreement.name} (${fee.agreement.label})` : null]
            .filter(Boolean)
            .join(' · ')}
          {amount ? ` · se paga hasta el día ${fee.dueDay}` : ''}
        </span>
      </div>
      {fee.dues.length ? (
        <ul className="cashMoves">
          {fee.dues.map(due => (
            <li key={due.id} className="cashMove">
              <div className="cashMove-main">
                <span className="cashMove-title">{due.label.replace(/^./, c => c.toUpperCase())}</span>
                {due.dueOn && due.status === 'PENDING' ? (
                  <span className="muted cashMove-meta">Vence {formatDay(due.dueOn)}</span>
                ) : null}
              </div>
              <div className="cashMove-side">
                <span className="cashAmount">{formatClp(due.amountCents)}</span>
                {due.status === 'PAID' ? (
                  <span className="pill pill-ready">Pagada</span>
                ) : due.overdue ? (
                  <span className="pill pill-inactive">Vencida</span>
                ) : (
                  <span className="pill">Pendiente</span>
                )}
              </div>
              {fee.onlinePayment && due.status === 'PENDING' ? (
                <div className="cashMove-actions">
                  <PayDueButton dueId={due.id} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="muted" style={{ fontSize: 13 }}>
        {fee.onlinePayment
          ? 'Puedes pagar aquí con Mercado Pago o directo a la escuela. Si algo no cuadra, habla con tu profesor.'
          : 'El pago se hace directo a la escuela. Si algo no cuadra, habla con tu profesor.'}
      </p>
    </div>
  );
}
