import { useCallback } from 'react';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { listClassPasses, type ClassPass } from '../services/schoolDay.service';
import { todayInChile } from '../utils/eventFormat';

const passDate = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeZone: 'UTC' });

export function ClassPassDetails({ pass }: { pass: ClassPass }) {
  const today = todayInChile();
  const state = pass.revokedAt ? 'Anulado' : pass.endsOn < today ? 'Vencido'
    : pass.remaining === 0 ? 'Agotado' : pass.startsOn > today ? 'Próximo' : 'Vigente';
  return <>
    <p>{pass.revokedAt || pass.endsOn < today
      ? `${pass.used} de ${pass.sessions} clases utilizadas`
      : `${pass.remaining} de ${pass.sessions} clases restantes`} · {state}</p>
    <p>Desde {passDate.format(new Date(pass.startsOn))} hasta {passDate.format(new Date(pass.endsOn))}</p>
  </>;
}

export default function ClassPassBalance({ dojoId, studentId, schoolName }: {
  dojoId: string;
  studentId: string;
  schoolName?: string;
}) {
  const load = useCallback(() => listClassPasses(dojoId, studentId), [dojoId, studentId]);
  const { data } = useAsyncResource(load, !!studentId && !!dojoId);
  const history = data?.filter(pass => !pass.revokedAt) ?? [];
  const current = history.filter(pass => pass.endsOn >= todayInChile());
  const passes = current.length ? current : history.slice(0, 1);
  if (!passes.length) return null;
  return <section className="card stack">
    <h3>Pases de clases{schoolName ? ` · ${schoolName}` : ''}</h3>
    {passes.map(pass => <div key={pass.id}><ClassPassDetails pass={pass} /></div>)}
  </section>;
}
