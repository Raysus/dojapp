import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import LessonPlanEditor from '../components/lessonPlan/LessonPlanEditor';
import PlanBar from '../components/lessonPlan/PlanBar';
import EmptyState from '../components/ui/EmptyState';
import LoadingCard from '../components/ui/LoadingCard';
import PageHeader from '../components/ui/PageHeader';
import { IconDojo } from '../components/icons';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { BLOCK_LABEL } from '../platform/lessonPlan';
import { schoolBack } from '../platform/routes';
import {
  archiveLessonPlan,
  createLessonPlan,
  listLessonPlans,
  updateLessonPlan,
  type LessonPlan,
  type LessonPlanInput,
} from '../services/lessonPlans.service';
import { apiErrorMessage } from '../utils/apiError';

type Editing = { mode: 'new'; initial?: LessonPlanInput } | { mode: 'edit'; plan: LessonPlan } | null;

const shortDate = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });

export default function DojoLessonPlans() {
  const { dojoId = '' } = useParams();
  const [plans, setPlans] = useState<LessonPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);

  useEffect(() => {
    let alive = true;
    listLessonPlans(dojoId)
      .then(rows => alive && setPlans(rows))
      .catch(e => alive && setError(getNetworkErrorMessage(e) ?? 'No se pudieron cargar los planes.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [dojoId]);

  const onSave = async (value: LessonPlanInput) => {
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      if (editing.mode === 'edit') {
        const saved = await updateLessonPlan(dojoId, editing.plan.id, { ...value, focus: value.focus ?? '' });
        setPlans(prev => [saved, ...prev.filter(p => p.id !== saved.id)]);
      } else {
        const saved = await createLessonPlan(dojoId, value);
        setPlans(prev => [saved, ...prev]);
      }
      setEditing(null);
    } catch (err) {
      setError(apiErrorMessage(err) ?? getNetworkErrorMessage(err) ?? 'No se pudo guardar el plan.');
    } finally {
      setSaving(false);
    }
  };

  const onArchive = async (plan: LessonPlan) => {
    if (!window.confirm(`¿Archivar «${plan.title}»? Las clases pasadas lo seguirán mostrando.`)) return;
    try {
      await archiveLessonPlan(dojoId, plan.id);
      setPlans(prev => prev.filter(p => p.id !== plan.id));
    } catch (err) {
      setError(apiErrorMessage(err) ?? 'No se pudo archivar.');
    }
  };

  return (
    <div className="stack">
      <PageHeader
        title="Planes de clase"
        subtitle="Organiza la clase en bloques con tiempos definidos y reutiliza tus planes. Selecciona el plan del día al registrar la asistencia y consúltalo en el tatami, incluso sin conexión."
        back={schoolBack(dojoId)}
      />

      <Link className="button secondary" to={`/dojos/${dojoId}/gestion/ciclos`}>Planificar por ciclos de varias semanas</Link>
      {error ? (
        <div className="alert error" role="alert">
          {error}
        </div>
      ) : null}

      {editing ? (
        <LessonPlanEditor
          key={editing.mode === 'edit' ? editing.plan.id : 'new'}
          initial={
            editing.mode === 'edit'
              ? { title: editing.plan.title, focus: editing.plan.focus ?? '', blocks: editing.plan.blocks }
              : editing.initial
          }
          saving={saving}
          onSave={value => void onSave(value)}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <div className="actionBar">
          <button className="button" type="button" onClick={() => setEditing({ mode: 'new' })}>
            + Nuevo plan
          </button>
        </div>
      )}

      {loading ? (
        <LoadingCard message="Cargando planes…" />
      ) : plans.length === 0 && !editing ? (
        <EmptyState
          icon={<IconDojo />}
          title="Aún no tienes planes"
          description="Parte con la plantilla clásica (calentamiento, kihon, kata, kumite y cierre) y ajústala a tu grupo."
        />
      ) : (
        <ul className="lessonPlanList">
          {plans.map(plan => (
            <li key={plan.id} className="card">
              <div className="dojo-cardHeader">
                <div>
                  <h3 style={{ margin: 0 }}>{plan.title}</h3>
                  <p className="muted" style={{ margin: '4px 0 0' }}>
                    {[
                      plan.focus,
                      `${plan.totalMinutes} min`,
                      plan.timesUsed
                        ? `usado ${plan.timesUsed} ${plan.timesUsed === 1 ? 'vez' : 'veces'}${plan.lastUsed ? `, la última el ${shortDate(plan.lastUsed)}` : ''}`
                        : 'sin usar',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
              </div>
              <PlanBar blocks={plan.blocks} />
              <ol className="lessonSummary">
                {plan.blocks.map((b, i) => (
                  <li key={i}>
                    <span className={`lessonDot lessonDot--${b.kind}`} aria-hidden="true" />
                    <strong>{BLOCK_LABEL[b.kind]}</strong> <span className="muted">{b.minutes}′</span>
                    {b.notes ? <span> · {b.notes}</span> : null}
                  </li>
                ))}
              </ol>
              <div className="actionBar">
                <button className="button secondary" type="button" onClick={() => setEditing({ mode: 'edit', plan })}>
                  Editar
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() =>
                    setEditing({
                      mode: 'new',
                      initial: {
                        title: `${plan.title} (copia)`.slice(0, 80),
                        focus: plan.focus ?? '',
                        blocks: plan.blocks,
                      },
                    })
                  }
                >
                  Duplicar
                </button>
                <button className="button ghost" type="button" onClick={() => void onArchive(plan)}>
                  Archivar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
