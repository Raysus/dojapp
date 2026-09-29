import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ConsentChoiceList from '../components/consents/ConsentChoiceList';
import StripeDots from '../components/StripeDots';
import EmptyState from '../components/ui/EmptyState';
import LoadingCard from '../components/ui/LoadingCard';
import PageHeader from '../components/ui/PageHeader';
import { IconDojo } from '../components/icons';
import { useAuth } from '../auth/AuthContext';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { medalsText } from '../platform/tournament';
import type { MyConsentBlock } from '../services/consents.service';
import { getMyChildren, signChildConsents, type Child, type ChildDojo } from '../services/guardians.service';
import { apiErrorMessage } from '../utils/apiError';
import { changedDecisions, initialSelection, type ConsentSelection } from '../utils/consents';
import { formatEventWhen } from '../utils/eventFormat';

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

function ChildConsents({
  studentId,
  childName,
  block,
  onSaved,
}: {
  studentId: string;
  childName: string;
  block: MyConsentBlock;
  onSaved: (block: MyConsentBlock) => void;
}) {
  const [open, setOpen] = useState(block.pendingCount > 0);
  const [selection, setSelection] = useState<ConsentSelection>(() => initialSelection(block.consents));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  const save = async () => {
    const decisions = changedDecisions(block.consents, selection);
    if (!decisions.length) {
      setMessage({ kind: 'success', text: 'No hay cambios que guardar.' });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const updated = await signChildConsents(studentId, block.dojoId, decisions);
      if (updated) {
        onSaved(updated);
        setSelection(initialSelection(updated.consents));
      }
      setMessage({ kind: 'success', text: 'Respuestas guardadas a tu nombre. Puedes cambiarlas cuando quieras.' });
    } catch (err) {
      setMessage({ kind: 'error', text: apiErrorMessage(err) ?? 'No se pudieron guardar las respuestas.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="familyConsents">
      <button type="button" className="listAction familyConsents-toggle" onClick={() => setOpen(v => !v)}>
        <span>Autorizaciones de {firstName(childName)}</span>
        {block.pendingCount ? (
          <span className="pill pill-consent-PENDING">{block.pendingCount} por responder</span>
        ) : (
          <span className="pill pill-consent-GRANTED">Al día</span>
        )}
      </button>
      {open ? (
        <div className="stack" style={{ marginTop: 10 }}>
          <ConsentChoiceList
            idPrefix={`${studentId}-${block.dojoId}`}
            current={block.consents}
            selection={selection}
            onChange={(kind, granted) => {
              setSelection(prev => ({ ...prev, [kind]: granted }));
              setMessage(null);
            }}
            disabled={saving}
          />
          {message ? <div className={`alert ${message.kind}`}>{message.text}</div> : null}
          <div>
            <button className="button" type="button" disabled={saving} onClick={() => void save()}>
              {saving ? 'Guardando…' : 'Guardar como apoderado/a'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ChildDojoCard({
  child,
  dojo,
  onConsents,
}: {
  child: Child;
  dojo: ChildDojo;
  onConsents: (block: MyConsentBlock) => void;
}) {
  const stats = dojo.stats;
  const name = firstName(child.name);
  const next = dojo.schedule?.next
    ? { slot: dojo.schedule.slots.find(s => s.id === dojo.schedule?.next?.slotId), date: dojo.schedule.next.date }
    : null;
  const lastPromotion = stats?.gradeHistory?.[0];

  return (
    <div className="familyDojo">
      <p className="muted familyDojo-name">{dojo.dojoName}</p>
      {stats ? (
        <>
          <p className="familyGrade">
            <strong>{stats.grade}</strong>
            {stats.stripes?.max ? <StripeDots count={stats.stripes.count} max={stats.stripes.max} /> : null}
          </p>
          {stats.examCall?.called ? (
            <p className="exam-callNotice" role="status">
              {name} está llamado/a a examen{stats.examCall.targetGrade ? ` (${stats.examCall.targetGrade})` : ''}
              {stats.examCall.notes ? ` · ${stats.examCall.notes}` : ''}
            </p>
          ) : stats.nextGrade ? (
            <p className="muted">
              {stats.nextGrade.requirementsMet
                ? `Cumple los requisitos para rendir ${stats.nextGrade.name}.`
                : `Para ${stats.nextGrade.name}: ${stats.nextGrade.gaps.join(' · ').toLowerCase()}.`}
            </p>
          ) : null}
          <p className="muted">
            Asistencia: {stats.attendance.attendedClasses}/{stats.attendance.totalClasses} clases (
            {stats.attendance.percentage}%)
          </p>
          {lastPromotion ? (
            <p className="muted">
              Último grado: {lastPromotion.toGrade} ·{' '}
              {new Date(lastPromotion.promotedAt).toLocaleDateString('es-CL')}
              {lastPromotion.certificateCode ? (
                <>
                  {' · '}
                  <Link className="link" to={`/diploma/${lastPromotion.certificateCode}`}>
                    Diploma
                  </Link>
                </>
              ) : null}
            </p>
          ) : null}
        </>
      ) : (
        <p className="muted">El sensei aún no le asigna grado en esta escuela.</p>
      )}

      {next?.slot ? (
        <p>
          Próxima clase: {formatEventWhen(next.date, next.slot.startTime)} · {next.slot.name}
        </p>
      ) : null}

      {dojo.events.length ? (
        <ul className="familyEvents">
          {dojo.events.slice(0, 3).map(event => (
            <li key={event.id}>
              <strong>{event.title}</strong>{' '}
              <span className="muted">
                {formatEventWhen(event.date, event.time)}
                {event.place ? ` · ${event.place}` : ''}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {dojo.consents ? (
        <ChildConsents studentId={child.studentId} childName={child.name} block={dojo.consents} onSaved={onConsents} />
      ) : null}
    </div>
  );
}

export default function FamilyPage() {
  const { user } = useAuth();
  const [children, setChildren] = useState<Child[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getMyChildren()
      .then(rows => alive && setChildren(rows))
      .catch(e => alive && setError(getNetworkErrorMessage(e) ?? 'No se pudo cargar la información de tu familia.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const replaceConsents = (studentId: string, block: MyConsentBlock) =>
    setChildren(prev =>
      prev.map(child =>
        child.studentId !== studentId
          ? child
          : {
              ...child,
              dojos: child.dojos.map(d => (d.dojoId === block.dojoId ? { ...d, consents: block } : d)),
            },
      ),
    );

  if (loading) return <LoadingCard message="Cargando tu familia…" />;

  return (
    <div className="stack">
      <PageHeader
        title="Mi familia"
        subtitle="El avance, las clases y los avisos de examen de tus hijos. Desde aquí respondes sus autorizaciones."
        action={
          user?.role === 'STUDENT' ? (
            <Link className="button secondary" to="/student">
              Mi entrenamiento
            </Link>
          ) : (
            <Link className="button secondary" to="/account">
              Mis datos
            </Link>
          )
        }
      />

      {error ? (
        <div className="alert error" role="alert">
          {error}
        </div>
      ) : null}

      {!error && children.length === 0 ? (
        <EmptyState
          icon={<IconDojo />}
          title="Aún no hay alumnos vinculados"
          description="Pide al sensei que te agregue como apoderado/a desde la ficha de tu hijo o hija."
        />
      ) : null}

      {children.map(child => {
        const medals = child.medals.gold + child.medals.silver + child.medals.bronze ? medalsText(child.medals) : null;
        return (
          <section key={child.studentId} className="card familyChild">
            <div className="dojo-cardHeader">
              <div>
                <h2 style={{ margin: 0 }}>{child.name}</h2>
                {child.relation || medals ? (
                  <p className="muted" style={{ margin: '4px 0 0' }}>
                    {[child.relation, medals].filter(Boolean).join(' · ')}
                  </p>
                ) : null}
              </div>
            </div>
            {child.dojos.map(dojo => (
              <ChildDojoCard
                key={dojo.dojoId}
                child={child}
                dojo={dojo}
                onConsents={block => replaceConsents(child.studentId, block)}
              />
            ))}
          </section>
        );
      })}
    </div>
  );
}
