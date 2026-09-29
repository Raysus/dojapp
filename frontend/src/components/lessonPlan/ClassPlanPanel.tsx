import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BLOCK_LABEL, fitText, timeline } from '../../platform/lessonPlan';
import {
  listLessonPlans,
  setClassPlan,
  type ClassPlan,
  type LessonPlan,
} from '../../services/lessonPlans.service';
import { apiErrorMessage } from '../../utils/apiError';
import PlanBar from './PlanBar';

type Props = {
  dojoId: string;
  date: string;
  slotId: string;
  value: ClassPlan | null;
  online: boolean;
  onChange: (value: ClassPlan) => void;
};

const shortDate = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' });

export default function ClassPlanPanel({ dojoId, date, slotId, value, online, onChange }: Props) {
  const [plans, setPlans] = useState<LessonPlan[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const plan = value?.plan ?? null;
  const last = value?.history[0] ?? null;

  const openPicker = async () => {
    setError(null);
    setPicking(true);
    setChoice(plan?.id ?? '');
    if (plans) return;
    try {
      setPlans(await listLessonPlans(dojoId));
    } catch (err) {
      setError(apiErrorMessage(err) ?? 'No se pudieron cargar tus planes.');
    }
  };

  const save = async (planId: string | null) => {
    setBusy(true);
    setError(null);
    try {
      onChange(await setClassPlan(dojoId, { date, slotId, planId }));
      setPicking(false);
    } catch (err) {
      setError(apiErrorMessage(err) ?? 'No se pudo guardar el plan de la clase.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card classPlan">
      <div className="dojo-cardHeader">
        <div>
          <h3 style={{ margin: 0 }}>Plan de la clase</h3>
          <p className="muted" style={{ margin: '4px 0 0' }}>
            {plan
              ? `${plan.title} · ${fitText(plan.totalMinutes, value?.classMinutes ?? null)}`
              : last
                ? `La última vez: ${last.title} (${shortDate(last.date)})`
                : 'Sin plan para esta clase.'}
          </p>
        </div>
        {online && !picking ? (
          <button className="button secondary" type="button" onClick={() => void openPicker()}>
            {plan ? 'Cambiar' : 'Elegir plan'}
          </button>
        ) : null}
      </div>

      {picking ? (
        plans && plans.length === 0 ? (
          <p className="muted" style={{ marginTop: 10 }}>
            Aún no tienes planes.{' '}
            <Link className="link" to={`/dojos/${dojoId}/planes-de-clase`}>
              Crea el primero
            </Link>
            .
          </p>
        ) : (
          <div className="actionBar" style={{ marginTop: 10 }}>
            <select
              className="input"
              aria-label="Plan para esta clase"
              value={choice}
              onChange={e => setChoice(e.target.value)}
              disabled={!plans || busy}
            >
              <option value="">{plans ? 'Elige un plan' : 'Cargando…'}</option>
              {(plans ?? []).map(p => (
                <option key={p.id} value={p.id}>
                  {p.title} · {p.totalMinutes} min{p.focus ? ` · ${p.focus}` : ''}
                </option>
              ))}
            </select>
            <button className="button" type="button" disabled={!choice || busy} onClick={() => void save(choice)}>
              Usar
            </button>
            {plan ? (
              <button className="button ghost" type="button" disabled={busy} onClick={() => void save(null)}>
                Quitar
              </button>
            ) : null}
            <button className="button ghost" type="button" onClick={() => setPicking(false)}>
              Cancelar
            </button>
          </div>
        )
      ) : null}

      {error ? (
        <p className="alert error" role="alert" style={{ marginTop: 10 }}>
          {error}
        </p>
      ) : null}

      {plan ? (
        <>
          <PlanBar blocks={plan.blocks} />
          <ol className="lessonTimeline">
            {timeline(plan.blocks).map((b, i) => (
              <li key={i} className={`lessonBlock--${b.kind}`}>
                <span className="lessonTimeline-time">
                  {b.from}–{b.to}′
                </span>
                <span>
                  <strong>{BLOCK_LABEL[b.kind]}</strong>
                  {b.notes ? <span className="muted"> · {b.notes}</span> : null}
                </span>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </div>
  );
}
