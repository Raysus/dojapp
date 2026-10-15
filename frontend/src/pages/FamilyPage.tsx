import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import ConsentChoiceList from '../components/consents/ConsentChoiceList';
import StripeDots from '../components/StripeDots';
import { pendingDue } from '../platform/fees';
import PayDueButton from '../components/PayDueButton';
import { cancelFeeMandate, startFeeMandate } from '../services/fees.service';
import { formatClp } from '../brand';
import EmptyState from '../components/ui/EmptyState';
import LoadingCard from '../components/ui/LoadingCard';
import PageHeader from '../components/ui/PageHeader';
import { ActionRow, SectionTabs, SectionTitle } from '../components/AppUi';
import {
  IconBelt,
  IconClock,
  IconFamily,
  IconFlag,
  IconMedal,
  IconSignature,
  IconWallet,
} from '../components/icons';
import { initialsOf } from '../components/initials';
import { useAuth } from '../auth/AuthContext';
import ClassRequestsCard from '../components/ClassRequestsCard';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { CONSENT_CATALOG } from '../legal/consents';
import { medalsText } from '../platform/tournament';
import type { MyConsentBlock } from '../services/consents.service';
import {
  getMyChildren,
  signChildConsents,
  type Child,
  type ChildDojo,
} from '../services/guardians.service';
import { apiErrorMessage } from '../utils/apiError';
import { changedDecisions, initialSelection, type ConsentSelection } from '../utils/consents';
import { formatEventWhen } from '../utils/eventFormat';

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

function AutoPayButton({
  dojoId,
  studentId,
  autoPay,
}: {
  dojoId: string;
  studentId: string;
  autoPay: { status: 'PENDING' | 'AUTHORIZED' } | null;
}) {
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(autoPay?.status === 'AUTHORIZED');
  const [error, setError] = useState<string | null>(null);

  const onClick = async () => {
    setError(null);
    if (active) {
      if (!window.confirm('¿Cancelar el cobro automático de esta mensualidad?')) return;
      setBusy(true);
      try {
        await cancelFeeMandate(dojoId, studentId);
        setActive(false);
      } catch (e) {
        setError(apiErrorMessage(e) ?? getNetworkErrorMessage(e) ?? 'No se pudo cancelar.');
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    try {
      const { url } = await startFeeMandate(dojoId, studentId);
      window.location.assign(url);
    } catch (e) {
      setError(apiErrorMessage(e) ?? getNetworkErrorMessage(e) ?? 'No pudimos abrir Mercado Pago.');
      setBusy(false);
    }
  };

  return (
    <>
      {error ? <div className="alert error">{error}</div> : null}
      <button className={active ? 'button ghost small' : 'button secondary small'} type="button" disabled={busy} onClick={() => void onClick()}>
        {busy ? 'Espera…' : active ? 'Cancelar cobro automático' : 'Autorizar cobro automático'}
      </button>
    </>
  );
}

const pendingOf = (child: Child) =>
  child.dojos.reduce((acc, d) => acc + (d.consents?.pendingCount ?? 0), 0);

function ChildConsents({
  studentId,
  childName,
  block,
  showDojo,
  onSaved,
}: {
  studentId: string;
  childName: string;
  block: MyConsentBlock;
  showDojo: boolean;
  onSaved: (block: MyConsentBlock) => void;
}) {
  const [open, setOpen] = useState(block.pendingCount > 0);
  const [selection, setSelection] = useState<ConsentSelection>(() =>
    initialSelection(block.consents),
  );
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
        if (!updated.pendingCount) setOpen(false);
      }
      setMessage({
        kind: 'success',
        text: 'Respuestas guardadas a tu nombre. Puedes cambiarlas cuando quieras.',
      });
    } catch (err) {
      setMessage({
        kind: 'error',
        text: apiErrorMessage(err) ?? 'No se pudieron guardar las respuestas.',
      });
    } finally {
      setSaving(false);
    }
  };

  const answered = CONSENT_CATALOG.filter(def => selection[def.kind] !== undefined).length;
  const changes = changedDecisions(block.consents, selection).length;

  return (
    <div className="card familyConsents">
      <button
        type="button"
        className="familyConsents-toggle"
        aria-expanded={open}
        aria-label={`Autorizaciones de ${firstName(childName)}`}
        onClick={() => setOpen(v => !v)}
      >
        <span>{showDojo ? block.dojoName : 'Autorizaciones'}</span>
        <span className="familyConsents-status">
          {block.pendingCount ? (
            <span className="pill pill-consent-PENDING">{block.pendingCount} por responder</span>
          ) : (
            <span className="pill pill-consent-GRANTED">Al día</span>
          )}
          <span className="familyConsents-chevron" aria-hidden="true">
            {open ? '▴' : '▾'}
          </span>
        </span>
      </button>
      {open ? (
        <div className="stack" style={{ marginTop: 12 }}>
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
          <div className="consentSaveBar">
            <span className="muted">
              {answered} de {CONSENT_CATALOG.length} respondidas
            </span>
            <button
              className="button"
              type="button"
              disabled={saving || !changes}
              onClick={() => void save()}
            >
              {saving ? 'Guardando…' : 'Guardar como apoderado/a'}
            </button>
          </div>
        </div>
      ) : null}
      {message ? (
        <div className={`alert ${message.kind}`} style={{ marginTop: 12 }}>
          {message.text}
        </div>
      ) : null}
    </div>
  );
}

function ChildSummary({ child }: { child: Child }) {
  const name = firstName(child.name);
  const totalMedals = child.medals.gold + child.medals.silver + child.medals.bronze;
  const medals = totalMedals ? medalsText(child.medals) : null;
  const main = child.dojos.find(d => d.stats) ?? child.dojos[0] ?? null;
  const stats = main?.stats ?? null;
  const pending = pendingOf(child);
  const multiDojo = child.dojos.length > 1;

  return (
    <>
      <section className="heroCard" aria-label={`Resumen de ${name}`}>
        <div className="row" style={{ alignItems: 'center' }}>
          <span className="avatar large" aria-hidden="true">
            {initialsOf(child.name)}
          </span>
          <div style={{ minWidth: 0 }}>
            {main ? <span className="heroKicker">{main.dojoName}</span> : null}
            <h2 className="heroTitle">{child.name}</h2>
            {child.relation || medals ? (
              <p style={{ margin: '2px 0 0', fontSize: 13 }}>
                {[child.relation ? `Eres su ${child.relation.toLowerCase()}` : null, medals]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            ) : null}
          </div>
        </div>
        {stats ? (
          <>
            <div className="heroMeta">
              <span className="heroChip">
                <IconBelt /> {stats.grade}
              </span>
              {stats.stripes?.max ? (
                <span className="heroChip">
                  <StripeDots count={stats.stripes.count} max={stats.stripes.max} />
                </span>
              ) : null}
            </div>
            <div className="heroStats">
              <div className="heroStat">
                <span className="heroStatValue">{stats.attendance.percentage}%</span>
                <span className="heroStatLabel">
                  {stats.attendance.attendedClasses}/{stats.attendance.totalClasses} clases
                </span>
              </div>
              <div className="heroStat">
                <span className="heroStatValue">{stats.gradeHistory?.length ?? 0}</span>
                <span className="heroStatLabel">Grados</span>
              </div>
              <div className="heroStat">
                <span className="heroStatValue">{totalMedals}</span>
                <span className="heroStatLabel">Medallas</span>
              </div>
            </div>
          </>
        ) : null}
      </section>

      {pending ? (
        <ActionRow
          to="/familia?ver=firmas"
          icon={<IconSignature />}
          tone="strike"
          title={`Autorizaciones de ${name}`}
          detail="Uso de imagen, avisos y torneos."
          trailing={<span className="pill pill-consent-PENDING">{pending} por responder</span>}
        />
      ) : null}

      {child.dojos.map(dojo => (
        <ChildDojoDetail key={dojo.dojoId} child={child} dojo={dojo} showDojo={multiDojo} />
      ))}
    </>
  );
}

function ChildDojoDetail({
  child,
  dojo,
  showDojo,
}: {
  child: Child;
  dojo: ChildDojo;
  showDojo: boolean;
}) {
  const stats = dojo.stats;
  const name = firstName(child.name);
  const next = dojo.schedule?.next
    ? {
        slot: dojo.schedule.slots.find(s => s.id === dojo.schedule?.next?.slotId),
        date: dojo.schedule.next.date,
      }
    : null;
  const lastPromotion = stats?.gradeHistory?.[0];
  const fee = dojo.fee;
  const due = fee ? pendingDue(fee) : null;

  return (
    <section className="stack" style={{ gap: 10 }}>
      <SectionTitle>{showDojo ? dojo.dojoName : 'En la escuela'}</SectionTitle>
      <ClassRequestsCard key={`${child.studentId}:${dojo.dojoId}`} dojoId={dojo.dojoId} studentId={child.studentId} slots={dojo.schedule?.slots ?? []} />
      <div className="actionList">
        {!stats ? (
          <div className="emptyHint">El sensei aún no le asigna grado en esta escuela.</div>
        ) : stats.examCall?.called ? (
          <div role="status">
            <ActionRow
              icon={<IconMedal />}
              tone="gold"
              title={`${name} rinde examen${
                stats.examCall.targetGrade ? ` a ${stats.examCall.targetGrade}` : ''
              }`}
              detail={stats.examCall.notes || 'El sensei te avisará el día y la hora.'}
            />
          </div>
        ) : stats.nextGrade ? (
          <ActionRow
            icon={<IconBelt />}
            tone={stats.nextGrade.requirementsMet ? 'tatami' : 'default'}
            title={`Siguiente grado: ${stats.nextGrade.name}`}
            detail={
              stats.nextGrade.requirementsMet
                ? 'Cumple los requisitos para rendir.'
                : `Le falta: ${stats.nextGrade.gaps.join(' · ').toLowerCase()}.`
            }
          />
        ) : null}

        {next?.slot ? (
          <ActionRow
            icon={<IconClock />}
            title={`Próxima clase · ${formatEventWhen(next.date, next.slot.startTime)}`}
            detail={next.slot.name}
          />
        ) : null}

        {dojo.events.slice(0, 3).map(event => (
          <ActionRow
            key={event.id}
            icon={<IconFlag />}
            tone="tatami"
            title={event.title}
            detail={`${formatEventWhen(event.date, event.time)}${
              event.place ? ` · ${event.place}` : ''
            }`}
          />
        ))}

        {fee ? (
          <ActionRow
            icon={<IconWallet />}
            tone={due?.overdue ? 'strike' : 'default'}
            title={
              due
                ? `Mensualidad de ${due.label} ${due.overdue ? 'vencida' : 'por pagar'} · ${formatClp(due.amountCents)}`
                : fee.amountCents
                  ? `Mensualidad · ${formatClp(fee.amountCents)} al mes`
                  : 'Mensualidad · sin cobro'
            }
            detail={[
              fee.plan?.name,
              fee.agreement ? `${fee.agreement.name} (${fee.agreement.label})` : null,
              fee.amountCents ? `se paga hasta el día ${fee.dueDay}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            trailing={due && fee.onlinePayment ? <PayDueButton dueId={due.id} /> : undefined}
          />
        ) : null}
        {fee?.onlinePayment && fee.amountCents ? (
          <AutoPayButton dojoId={fee.dojoId} studentId={child.studentId} autoPay={fee.autoPay ?? null} />
        ) : null}

        {lastPromotion ? (
          <ActionRow
            icon={<IconMedal />}
            title={`Último grado: ${lastPromotion.toGrade}`}
            detail={new Date(lastPromotion.promotedAt).toLocaleDateString('es-CL')}
            trailing={
              lastPromotion.certificateCode ? (
                <Link
                  className="button secondary small"
                  to={`/diploma/${lastPromotion.certificateCode}`}
                >
                  Diploma
                </Link>
              ) : undefined
            }
          />
        ) : null}
      </div>
    </section>
  );
}

export default function FamilyPage() {
  const { user } = useAuth();
  const location = useLocation();
  const view = new URLSearchParams(location.search).get('ver') === 'firmas' ? 'firmas' : 'resumen';
  const [children, setChildren] = useState<Child[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getMyChildren()
      .then(rows => alive && setChildren(rows))
      .catch(
        e =>
          alive &&
          setError(getNetworkErrorMessage(e) ?? 'No se pudo cargar la información de tu familia.'),
      )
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
              dojos: child.dojos.map(d =>
                d.dojoId === block.dojoId ? { ...d, consents: block } : d,
              ),
            },
      ),
    );

  if (loading) return <LoadingCard message="Cargando tu familia…" />;

  const selected = children.find(c => c.studentId === selectedId) ?? children[0] ?? null;
  const totalPending = children.reduce((acc, c) => acc + pendingOf(c), 0);
  const ownHome =
    user?.role === 'STUDENT'
      ? { to: '/student', label: 'Mi entrenamiento' }
      : user?.role === 'PROFESSOR'
        ? { to: '/professor', label: 'Ir a mi escuela' }
        : null;

  return (
    <div className="screen">
      <div className="desktopOnly">
        <PageHeader
          title="Mi familia"
          subtitle="El avance, las clases y los avisos de examen de tus hijos. Desde aquí respondes sus autorizaciones."
          action={
            ownHome ? (
              <Link className="button secondary" to={ownHome.to}>
                {ownHome.label}
              </Link>
            ) : undefined
          }
        />
      </div>
      <div className={ownHome ? undefined : 'desktopOnly'}>
        <SectionTabs
          label="Secciones de familia"
          items={[
            { to: '/familia', label: 'Resumen', active: view === 'resumen' },
            {
              to: '/familia?ver=firmas',
              label: 'Firmas',
              active: view === 'firmas',
              badge: totalPending || undefined,
            },
          ]}
        />
      </div>

      {error ? (
        <div className="alert error" role="alert">
          {error}
        </div>
      ) : null}

      {!error && children.length === 0 ? (
        <EmptyState
          icon={<IconFamily />}
          title="Aún no hay alumnos vinculados"
          description="Pide al sensei que te agregue como apoderado/a desde la ficha de tu hijo o hija."
        />
      ) : null}

      {view === 'resumen' && children.length > 1 ? (
        <div className="childSwitcher" role="tablist" aria-label="Elegir hijo o hija">
          {children.map(child => {
            const active = child.studentId === selected?.studentId;
            const pending = pendingOf(child);
            return (
              <button
                key={child.studentId}
                type="button"
                role="tab"
                aria-selected={active}
                className={`childChip${active ? ' active' : ''}`}
                onClick={() => setSelectedId(child.studentId)}
              >
                <span className="avatar" aria-hidden="true">
                  {initialsOf(child.name)}
                </span>
                {firstName(child.name)}
                {pending ? <span className="sectionTabBadge">{pending}</span> : null}
              </button>
            );
          })}
        </div>
      ) : null}

      {view === 'resumen' && selected ? <ChildSummary child={selected} /> : null}

      {view === 'firmas' && children.length ? (
        <>
          <p className="muted" style={{ fontSize: 14 }}>
            Respondes a tu nombre como apoderado/a. Puedes cambiar cada respuesta cuando quieras.
          </p>
          {children.map(child => {
            const blocks = child.dojos.filter(d => d.consents);
            if (!blocks.length) return null;
            return (
              <section key={child.studentId} className="stack" style={{ gap: 10 }}>
                <SectionTitle>{child.name}</SectionTitle>
                {blocks.map(dojo => (
                  <ChildConsents
                    key={dojo.dojoId}
                    studentId={child.studentId}
                    childName={child.name}
                    block={dojo.consents!}
                    showDojo={blocks.length > 1}
                    onSaved={block => replaceConsents(child.studentId, block)}
                  />
                ))}
              </section>
            );
          })}
          {!children.some(c => c.dojos.some(d => d.consents)) ? (
            <div className="emptyHint">No hay autorizaciones que responder.</div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
