import {GroupChangeCard} from './ContinuityTools';
import ClassPassBalance from './ClassPassBalance';
import EnrollmentRenewalCard from './EnrollmentRenewalCard';
import { eventRegistrationPath } from '../services/eventRegistration.service';
import {StudentDocuments} from './StudentDocuments';
import { FamilySurveys } from './FamilySurveys';
import { ExamTheoryPanel } from './ExamTheoryPanel';
import { LearningGoals, ExamReadiness } from './StudentDevelopment';
import SchoolCalendar from './SchoolCalendar';
import SchoolAnnouncements from './SchoolAnnouncements';
import FamilyReports from './FamilyReports';
import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { getNetworkErrorMessage } from "../hooks/useNetworkStatus";
import {
  getMyContents,
  getMyStats,
  getMyUpcomingEvents,
  type StudentContentsByDojo,
  type StudentEventsByDojo,
  type StudentStatsByDojo,
  type StudentUpcomingEvent,
} from '../services/students.service';
import { getMyProfile } from '../services/users.service';
import { getMyConsents } from '../services/consents.service';
import { getMySchedule, type MyScheduleBlock } from '../services/schedule.service';
import { getMyFees, type MyFee } from '../services/fees.service';
import { formatClp } from '../brand';
import { WEEKDAYS, slotTimeLabel } from '../platform/schedule';
import { formatContentType } from '../utils/contentType';
import { formatEventWhen } from '../utils/eventFormat';
import PageHeader from './ui/PageHeader';
import EmptyState from './ui/EmptyState';
import LoadingCard from './ui/LoadingCard';
import {
  IconBook,
  IconCalendar,
  IconCheck,
  IconClock,
  IconDojo,
  IconFamily,
  IconFlag,
  IconMedal,
  IconSignature,
  IconUser,
  IconWallet,
} from './icons';
import StripeDots from './StripeDots';
import MyBudoCard from './MyBudoCard';
import MyFeeCard from './MyFeeCard';
import ClassRequestsCard from './ClassRequestsCard';
import MyTournamentCalls from './tournament/MyTournamentCalls';
import { pendingDue } from '../platform/fees';
import { ActionRow, SectionTitle, Tile, TileGroup } from './AppUi';
import FamilyNavigation from './FamilyNavigation';

type Section = 'inicio' | 'material' | 'clases' | 'progreso' | 'gestiones' | 'encuestas';
type StudentArea = 'inicio' | 'clases' | 'progreso' | 'gestiones';

const SECTION_PATH: Record<Section, string> = {
  inicio: '/student',
  material: '/student/material',
  clases: '/student/clases',
  progreso: '/student/progreso',
  gestiones: '/student/gestiones',
  encuestas: '/student/encuestas',
};

const SECTION_LABEL: Record<Section, string> = {
  inicio: 'Inicio',
  material: 'Material',
  clases: 'Clases',
  progreso: 'Progreso',
  gestiones: 'Gestiones',
  encuestas: 'Encuestas',
};

/** Old links (push notices, bookmarks) used hashes on /student. */
const LEGACY_HASH: Record<string, Section> = {
  '#material': 'material',
  '#examen': 'progreso',
  '#libreta': 'progreso',
  '#eventos': 'clases',
};

function sectionFromPath(pathname: string): Section | null {
  const found = (Object.keys(SECTION_PATH) as Section[]).find(
    key => SECTION_PATH[key] === pathname,
  );
  return found ?? null;
}

type DashboardData = {
  dojos: { dojoId: string; dojoName: string }[];
  items: StudentContentsByDojo[];
  eventBlocks: StudentEventsByDojo[];
  stats: StudentStatsByDojo[];
  schedule: MyScheduleBlock[];
  fees: MyFee[];
  hasMembership: boolean;
  consentPending: number;
  guardianConsentsPending?: boolean;
  childCount: number;
  firstName: string;
  statsWarning: string | null;
};

function firstNameOf(name?: string | null) {
  return (name ?? '').trim().split(/\s+/)[0] ?? '';
}

function nextClassOf(block: MyScheduleBlock | undefined) {
  if (!block?.next) return null;
  const slot = block.slots.find(s => s.id === block.next?.slotId);
  return slot || (block.next.name && block.next.startTime) ? { when: formatEventWhen(block.next.date, block.next.startTime ?? slot!.startTime), name: [block.next.name ?? slot!.name, block.next.note].filter(Boolean).join(" · ") } : null;
}

export function ScheduleCard({
  block,
  showDojo,
}: {
  block: MyScheduleBlock;
  showDojo: boolean;
}) {
  const next = nextClassOf(block);
  const days = WEEKDAYS.map(day => ({
    ...day,
    slots: block.slots.filter(s => s.weekday === day.value),
  })).filter(day => day.slots.length);
  return (
    <div className="card stack">
      <h3>{showDojo ? `Horario · ${block.dojoName}` : 'Horario semanal'}</h3>
      {next ? (
        <ActionRow
          icon={<IconClock />}
          tone="gold"
          title={`Próxima clase: ${next.when}`}
          detail={next.name}
        />
      ) : null}
      <SchoolCalendar key={block.dojoId} dojoId={block.dojoId} />
      <ul className="scheduleNext" style={{ listStyle: 'none', padding: 0 }}>
        {days.map(day => (
          <li key={day.value}>
            <span>{day.label}</span>
            <span className="muted">
              {day.slots.map(s => `${s.name} ${slotTimeLabel(s)}`).join(' · ')}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function UpcomingEventsCard({
  events,
  title,
}: {
  events: StudentUpcomingEvent[];
  title: string;
}) {
  if (!events.length) return null;
  return (
    <div className="card">
      <h3>{title}</h3>
      <ul className="content-list" style={{ marginTop: 14 }}>
        {events.map(event => (
          <li key={event.id}>
            <span className="content-listItem">
              <span className="content-listItemMain">
                <span className="content-listItemTitle">{event.title}</span>
                <span className="content-listItemMeta">
                  {formatEventWhen(event.date, event.time)}
                  {event.place ? ` · ${event.place}` : ''}
                </span>
                {event.body ? <span className="muted">{event.body}</span> : null}
              </span>
            </span>
            {event.registrationEnabled && <Link className="button secondary small" to={eventRegistrationPath(event.id)}>Inscripción al evento</Link>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ContentList({
  block,
  studentId,
}: {
  block: StudentContentsByDojo;
  studentId?: string;
}) {
  const navigate = useNavigate();
  return (
    <ul className="content-list">
      {block.contents.map(c => (
        <li key={c.id}>
          <button
            type="button"
            className={`listAction content-item unlocked${c.completed ? " completed" : ""}`}
            onClick={() =>
              navigate(
                studentId
                  ? `/familia/hijos/${studentId}/dojos/${block.dojoId}/contents/${c.id}`
                  : `/dojos/${block.dojoId}/contents/${c.id}`,
              )
            }
          >
            <span className="content-listItem">
              <span className="content-listItemMain">
                <span className="content-listItemTitle">{c.title}</span>
                <span className="content-listItemMeta">
                  {c.gradeId ? 'De tu grado' : 'Para toda la escuela'}
                  {c.completed ? ' · Visto' : ''}
                </span>
              </span>
              <span className="content-typeBadge">{formatContentType(c.type)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function HomeSection({ data }: { data: DashboardData }) {
  const { items, stats, eventBlocks, schedule } = data;
  const main = stats[0] ?? null;
  const mainBlock = items.find(b => b.dojoId === main?.dojoId) ?? items[0] ?? null;
  const dojoName = main?.dojoName ?? mainBlock?.dojoName ?? eventBlocks[0]?.dojoName ?? '';
  const grade = main?.grade ?? mainBlock?.grade ?? null;
  const contentsCount = items.reduce((acc, b) => acc + b.contents.length, 0);
  const next = nextClassOf(
    schedule.find(s => s.dojoId === (main?.dojoId ?? mainBlock?.dojoId)) ?? schedule[0],
  );
  const nextEvent = eventBlocks.flatMap(b => b.events)[0] ?? null;
  const latest = mainBlock ? { ...mainBlock, contents: mainBlock.contents.slice(0, 3) } : null;
  const examCall = stats.find(s => s.examCall?.called) ?? null;
  const feeWithDue = data.fees.find(fee => pendingDue(fee)) ?? null;
  const feeDue = feeWithDue ? pendingDue(feeWithDue) : null;

  return (
    <>
      <section className="heroCard" aria-label="Tu resumen">
        <div>
          {dojoName ? <span className="heroKicker">{dojoName}</span> : null}
          <h2 className="heroTitle">{data.firstName ? `Hola, ${data.firstName}` : 'Hola'}</h2>
        </div>
        <div className="heroMeta">
          {grade ? (
            <span className="heroChip">
              <IconMedal /> {grade}
            </span>
          ) : null}
          {main?.stripes?.max ? (
            <span className="heroChip">
              <StripeDots count={main.stripes.count} max={main.stripes.max} />
            </span>
          ) : null}
          {examCall ? (
            <span className="heroChip gold">
              Llamado a examen
              {examCall.examCall.targetGrade ? ` · ${examCall.examCall.targetGrade}` : ''}
            </span>
          ) : null}
        </div>
        <div className="heroStats">
          <div className="heroStat">
            <span className="heroStatValue">{main ? `${main.attendance.percentage}%` : '—'}</span>
            <span className="heroStatLabel">Asistencia</span>
          </div>
          <div className="heroStat">
            <span className="heroStatValue">{main ? main.attendance.attendedClasses : '—'}</span>
            <span className="heroStatLabel">Clases</span>
          </div>
          <div className="heroStat">
            <span className="heroStatValue">{contentsCount}</span>
            <span className="heroStatLabel">Material</span>
          </div>
        </div>
        <div className="heroActions">
          <Link className="button gold" to={SECTION_PATH.material}>
            Ver material
          </Link>
          <Link className="button onInk" to={SECTION_PATH.progreso}>
            Mi progreso
          </Link>
        </div>
      </section>

      {data.consentPending || examCall || feeDue || data.childCount || data.statsWarning ? (
        <section className="stack" style={{ gap: 10 }}>
          <SectionTitle>Para ti</SectionTitle>
          <div className="actionList">
            {data.consentPending ? (
              <ActionRow
                to="/student/autorizaciones"
                icon={<IconSignature />}
                tone="strike"
                title={data.guardianConsentsPending ? 'Tu apoderado tiene autorizaciones por responder' : `Tienes ${data.consentPending} ${
                  data.consentPending === 1 ? 'autorización' : 'autorizaciones'
                } por responder`}
                detail="Participación, lesiones y uso de imagen."
              />
            ) : null}
            {examCall ? (
              <ActionRow
                to={`${SECTION_PATH.progreso}?ver=evaluacion`}
                icon={<IconMedal />}
                tone="gold"
                title="Estás llamado a examen"
                detail={
                  examCall.examCall.targetGrade
                    ? `Rindes ${examCall.examCall.targetGrade}.`
                    : 'Revisa los detalles.'
                }
              />
            ) : null}
            {feeDue ? (
              <ActionRow
                to={SECTION_PATH.gestiones}
                icon={<IconWallet />}
                tone={feeDue.overdue ? 'strike' : undefined}
                title={`${feeDue.label} · ${feeDue.overdue ? 'vencido' : 'por pagar'}`}
                detail={`${formatClp(feeDue.amountCents)}${feeWithDue?.canPay === false ? ' · paga tu apoderado responsable' : feeWithDue?.onlinePayment ? ' · revisa las opciones de pago' : ''}`}
              />
            ) : null}
            {data.childCount ? (
              <ActionRow
                to="/familia"
                icon={<IconFamily />}
                title="Mi familia"
                detail={`Eres apoderado/a de ${
                  data.childCount === 1 ? 'un alumno' : `${data.childCount} alumnos`
                }.`}
              />
            ) : null}
            {data.statsWarning ? (
              <div className="alert error" role="status">
                {data.statsWarning}
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {next || nextEvent ? (
        <section className="stack" style={{ gap: 10 }}>
          <SectionTitle action={<Link to={SECTION_PATH.clases}>Ver horario</Link>}>
            Próximas actividades
          </SectionTitle>
          <div className="actionList">
            {next ? (
              <ActionRow
                to={SECTION_PATH.clases}
                icon={<IconClock />}
                title={`Próxima clase · ${next.when}`}
                detail={next.name}
              />
            ) : null}
            {nextEvent ? (
              <ActionRow
                to={SECTION_PATH.clases}
                icon={<IconFlag />}
                tone="tatami"
                title={nextEvent.title}
                detail={`${formatEventWhen(nextEvent.date, nextEvent.time)}${
                  nextEvent.place ? ` · ${nextEvent.place}` : ''
                }`}
              />
            ) : null}
          </div>
        </section>
      ) : null}

      {latest?.contents.length ? (
        <section className="stack" style={{ gap: 10 }}>
          <SectionTitle action={<Link to={SECTION_PATH.material}>Ver todo</Link>}>
            Lo último en material
          </SectionTitle>
          <ContentList block={latest} />
        </section>
      ) : null}

      <TileGroup title="Atajos">
        <Tile
          to="/student/autorizaciones"
          icon={<IconSignature />}
          label="Firmas"
          hint="Autorizaciones"
          badge={data.consentPending || null}
        />
        <Tile
          to={SECTION_PATH.gestiones}
          icon={<IconWallet />}
          label="Gestiones"
          hint="Pagos y documentos"
        />
        {data.childCount ? (
          <Tile to="/familia" icon={<IconFamily />} label="Mi familia" hint="Tus hijos" />
        ) : (
          <Tile to="/account" icon={<IconUser />} label="Mis datos" hint="Perfil y contacto" />
        )}
      </TileGroup>
    </>
  );
}

export function MaterialSection({
  data,
  studentId,
}: {
  data: Pick<DashboardData, "items">;
  studentId?: string;
}) {
  const blocks = data.items;
  if (!blocks.length) {
    return (
      <EmptyState
        icon={<IconBook />}
        title="Sin material todavía"
        description="Cuando tu profesor publique material para tu grado, aparecerá aquí."
      />
    );
  }
  return (
    <>
      <p className="muted" style={{ fontSize: 14 }}>
        El material de tu grado. Lo de más adelante aparece cuando tu profesor lo habilite o
        apruebes el examen. La escuela registra la marca «Visto» al revisar tu avance.
      </p>
      {blocks.map(block => (
        <section key={block.dojoId} className="stack" style={{ gap: 10 }}>
          <SectionTitle>
            {blocks.length > 1 ? `${block.dojoName} · ${block.grade}` : block.grade}
          </SectionTitle>
          {block.contents.length ? (
            <ContentList block={block} studentId={studentId} />
          ) : (
            <div className="emptyHint">Tu profesor aún no publica material para tu grado.</div>
          )}
        </section>
      ))}
    </>
  );
}

function ClassesSection({ data, studentId }: { data: DashboardData; studentId: string }) {
  const withSlots = data.schedule.filter(block => block.slots.length);
  const multi = new Set([...data.schedule, ...data.eventBlocks].map(b => b.dojoId)).size > 1;
  const events = data.eventBlocks.filter(block => block.events.length);
  const passes = data.dojos.map(dojo => <ClassPassBalance key={dojo.dojoId}
    dojoId={dojo.dojoId} studentId={studentId} schoolName={dojo.dojoName} />);
  if (!withSlots.length && !events.length) {
    return (
      <div className="stack">{passes}<MyTournamentCalls /><EmptyState
        icon={<IconCalendar />}
        title="Sin horario publicado"
        description="Cuando tu escuela publique el horario o un evento, lo verás aquí."
      /></div>
    );
  }
  return (
    <>
      {withSlots.length ? (
        withSlots.map(block => <div className="stack" key={block.dojoId}>
          <ClassRequestsCard dojoId={block.dojoId} studentId={studentId} slots={block.slots} />
          <ScheduleCard block={block} showDojo={multi} />
        </div>)
      ) : (
        <p className="emptyHint">Tu escuela aún no publica el horario semanal.</p>
      )}
      <MyTournamentCalls />
      {passes}
      {events.map(block => (
        <UpcomingEventsCard
          key={block.dojoId}
          events={block.events}
          title={multi ? `Próximos eventos · ${block.dojoName}` : 'Próximos eventos'}
        />
      ))}
    </>
  );
}

export function ProgressSection({
  data,
  book,
}: {
  data: Pick<DashboardData, "stats" | "statsWarning">;
  book?: ReactNode;
}) {
  const multi = data.stats.length > 1;
  return (
    <>
      {data.statsWarning ? (
        <div className="alert error" role="status">
          {data.statsWarning}
        </div>
      ) : null}
      {data.stats.map(s => (
        <div key={s.dojoId} className="card stack">
          <div className="dojo-cardTitle">
            <span className="dojo-cardIcon" aria-hidden="true">
              <IconMedal />
            </span>
            <div>
              <h2>{s.grade}</h2>
              {multi ? <p className="muted">{s.dojoName}</p> : null}
              {s.stripes?.max ? <StripeDots count={s.stripes.count} max={s.stripes.max} /> : null}
            </div>
          </div>

          {s.examCall?.called ? (
            <ActionRow
              icon={<IconMedal />}
              tone="gold"
              title={`Estás llamado a examen${
                s.examCall.targetGrade ? ` (${s.examCall.targetGrade})` : ''
              }`}
              detail={s.examCall.notes ?? 'Tu profesor te avisará fecha y hora.'}
            />
          ) : s.nextGrade ? (
            <ActionRow
              icon={<IconCheck />}
              tone={s.nextGrade.requirementsMet ? 'tatami' : 'default'}
              title={`Siguiente grado: ${s.nextGrade.name}`}
              detail={
                s.nextGrade.requirementsMet
                  ? 'Cumples los requisitos para rendir.'
                  : `Te falta: ${s.nextGrade.gaps.join(' · ').toLowerCase()}.`
              }
            />
          ) : null}

          <div>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong>Asistencia · {s.attendance.percentage}%</strong>
              <span className="muted">
                {s.attendance.attendedClasses}/{s.attendance.totalClasses} clases
              </span>
            </div>
            <div className="progress" style={{ marginTop: 8 }}>
              <div className="progress-bar" style={{ width: `${s.attendance.percentage}%` }} />
            </div>
          </div>

          {s.gradeHistory?.length ? (
            <div>
              <strong>Historial de grados</strong>
              <ul className="timeline compact">
                {s.gradeHistory.slice(0, 6).map(row => (
                  <li key={row.id}>
                    <span className="timeline-title">
                      {row.fromGrade ? `${row.fromGrade} → ${row.toGrade}` : row.toGrade}
                    </span>
                    <span className="muted">
                      {' '}
                      · {new Date(row.promotedAt).toLocaleDateString('es-CL')}
                      {row.viaExam ? ' · examen' : ''}
                    </span>
                    {row.certificateCode ? (
                      <>
                        {' '}
                        <Link className="link" to={`/diploma/${row.certificateCode}`}>
                          Diploma
                        </Link>
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ))}
      {!data.stats.length && !data.statsWarning ? (
        <div className="emptyHint">
          Cuando tengas grado y asistencia registrada, verás tu avance aquí.
        </div>
      ) : null}
      {book ?? <MyBudoCard />}
    </>
  );
}

let cache: { userId: string; data: DashboardData } | null = null;

export default function StudentDashboard() {
  const location = useLocation();
  const { user } = useAuth();
  const userId = user?.sub ?? '';
  const section = sectionFromPath(location.pathname) ?? 'inicio';
  const area: StudentArea = section === 'material' ? 'clases' : section === 'encuestas' ? 'gestiones' : section;
  const requestedView = new URLSearchParams(location.search).get('ver');
  const view = section === 'material' ? 'material'
    : section === 'encuestas' ? 'encuestas'
    : area === 'progreso' ? (requestedView === 'evaluacion' || requestedView === 'informes' ? requestedView : 'avance')
    : area === 'gestiones' ? (requestedView === 'documentos' || requestedView === 'encuestas' ? requestedView : 'pagos')
    : 'horario';
  const cachedData = cache?.userId === userId ? cache.data : null;
  const [data, setData] = useState<DashboardData | null>(cachedData);
  const [loading, setLoading] = useState(!cachedData);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    async function load() {
      try {
        setError(null);
        let statsWarning: string | null = null;
        const [contents, s, profile, upcoming, consents, mySchedule, fees] = await Promise.all([
          getMyContents(),
          getMyStats().catch(() => {
            statsWarning = 'No se pudo cargar la asistencia.';
            return [] as StudentStatsByDojo[];
          }),
          getMyProfile().catch(() => null),
          getMyUpcomingEvents().catch(() => [] as StudentEventsByDojo[]),
          getMyConsents().catch(() => []),
          getMySchedule().catch(() => [] as MyScheduleBlock[]),
          getMyFees().catch(() => [] as MyFee[]),
        ]);

        if (!mounted) return;
        const dojos = new Map<string, { dojoId: string; dojoName: string }>();
        for (const dojo of profile?.dojos ?? []) dojos.set(dojo.id, { dojoId: dojo.id, dojoName: dojo.name });
        for (const block of [...contents, ...s, ...upcoming, ...mySchedule, ...fees]) {
          dojos.set(block.dojoId, { dojoId: block.dojoId, dojoName: block.dojoName });
        }
        const next: DashboardData = {
          dojos: [...dojos.values()],
          items: contents,
          eventBlocks: upcoming,
          stats: s,
          schedule: mySchedule,
          fees,
          consentPending: consents.reduce((acc, b) => acc + b.pendingCount, 0),
          guardianConsentsPending: consents.some(block => block.requiresGuardian && block.pendingCount > 0),
          childCount: profile?.children ?? 0,
          firstName: firstNameOf(profile?.name),
          hasMembership:
            (profile?.dojos?.length ?? 0) > 0 || contents.length > 0 || upcoming.length > 0,
          statsWarning,
        };
        if (userId) cache = { userId, data: next };
        setData(next);
      } catch (e) {
        if (!mounted) return;
        setError(getNetworkErrorMessage(e) ?? 'No se pudieron cargar tus contenidos.');
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void load();

    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);

    return () => {
      mounted = false;
      window.removeEventListener('focus', onFocus);
    };
  }, [userId]);

  const legacy = location.pathname === '/student' ? LEGACY_HASH[location.hash] : undefined;
  if (legacy) return <Navigate to={SECTION_PATH[legacy]} replace />;
  if (!sectionFromPath(location.pathname) && location.pathname.startsWith('/student/')) {
    return <Navigate to={SECTION_PATH.inicio} replace />;
  }

  if (loading && !data) return <LoadingCard message="Cargando tu entrenamiento…" />;
  if (error && !data) {
    return (
      <div className="stack">
        <div className="card alert error" role="alert">
          {error}
        </div>
        <button className="button secondary" type="button" onClick={() => window.location.reload()}>
          Reintentar
        </button>
      </div>
    );
  }
  if (!data) return null;

  const renewals = data.dojos.map(s => <EnrollmentRenewalCard key={s.dojoId}
    dojoId={s.dojoId} studentId={userId} schoolName={s.dojoName}
    documentsPath={`${SECTION_PATH.gestiones}?ver=documentos`} consentsPath="/student/autorizaciones" />);

  const sections = area === 'clases' ? [
    { to: SECTION_PATH.clases, label: 'Horario y actividades', active: view === 'horario' },
    { to: SECTION_PATH.material, label: 'Material de estudio', active: view === 'material' },
  ] : area === 'progreso' ? [
    { to: SECTION_PATH.progreso, label: 'Mi avance', active: view === 'avance' },
    { to: `${SECTION_PATH.progreso}?ver=evaluacion`, label: 'Evaluación', active: view === 'evaluacion' },
    { to: `${SECTION_PATH.progreso}?ver=informes`, label: 'Informes', active: view === 'informes' },
  ] : area === 'gestiones' ? [
    { to: SECTION_PATH.gestiones, label: 'Pagos', active: view === 'pagos' },
    { to: '/student/autorizaciones', label: 'Autorizaciones', active: false, badge: data.consentPending || undefined },
    { to: `${SECTION_PATH.gestiones}?ver=documentos`, label: 'Documentos', active: view === 'documentos' },
    { to: SECTION_PATH.encuestas, label: 'Encuestas', active: view === 'encuestas' },
  ] : [];
  const navigation = (
    <FamilyNavigation
      label={`Opciones de ${SECTION_LABEL[area].toLowerCase()}`}
      sections={sections}
    />
  );

  if (section === 'inicio' && !data.items.length && !data.eventBlocks.length && !data.stats.length) {
    return (
      <div className="screen">
        <div className="desktopOnly">
          <PageHeader title="Mi entrenamiento" />
        </div>
        {navigation}
        <EmptyState
          icon={<IconDojo />}
          title={data.hasMembership ? 'Sin contenidos disponibles' : 'Sin escuela asignada'}
          description={
            data.hasMembership
              ? 'Pide a tu profesor que te asigne un grado o publique material para tu nivel.'
              : 'Pide a tu profesor o a un administrador que te asigne a una escuela y un grado. Cuando lo hagan, verás aquí tu material.'
          }
        />
        <div className="actionList">
          {data.consentPending ? (
            <ActionRow
              to="/student/autorizaciones"
              icon={<IconSignature />}
              tone="strike"
              title={data.guardianConsentsPending ? 'Tu apoderado tiene autorizaciones por responder' : `Tienes ${data.consentPending} ${
                data.consentPending === 1 ? 'autorización' : 'autorizaciones'
              } por responder`}
            />
          ) : null}
          {data.childCount ? (
            <ActionRow
              to="/familia"
              icon={<IconFamily />}
              title="Mi familia"
              detail="Revisa a tus hijos."
            />
          ) : null}
        </div>
        {renewals}
        <Link className="button secondary block" to="/account">
          Completar mis datos
        </Link>
      </div>
    );
  }

  return (
    <div className="screen">
      <div className="desktopOnly">
        <PageHeader title={area === 'inicio' ? 'Mi entrenamiento' : SECTION_LABEL[area]} />
      </div>
      {navigation}
      <div className="stack familyNavigation-content">
        {area === 'inicio' ? <>{data.dojos.map(s => <SchoolAnnouncements key={s.dojoId} dojoId={s.dojoId} />)}
          {renewals}
          <HomeSection data={data} />
        </> : null}
        {area === 'clases' && view === 'material' ? <MaterialSection data={data} /> : null}
        {area === 'clases' && view === 'horario' ? <>
          <ClassesSection data={data} studentId={userId} />
          {data.dojos.map(s => <GroupChangeCard key={s.dojoId} dojoId={s.dojoId} studentId={userId} />)}
        </> : null}
        {area === 'progreso' && view === 'avance' ? <>
          <ProgressSection data={data} />
          {data.dojos.map(s => <div className="stack" key={s.dojoId}>
            {data.dojos.length > 1 ? <h3>{s.dojoName}</h3> : null}
            <LearningGoals dojoId={s.dojoId} studentId={userId}/>
          </div>)}
        </> : null}
        {area === 'progreso' && view === 'evaluacion' ? <>
          <h2 className="familyNavigation-contentHeading">Preparación y evaluación</h2>
          {data.dojos.map(s => <div className="stack" key={s.dojoId}>
            {data.dojos.length > 1 ? <h3>{s.dojoName}</h3> : null}
            <ExamReadiness dojoId={s.dojoId} studentId={userId}/>
            <ExamTheoryPanel dojoId={s.dojoId} studentId={userId}/>
          </div>)}
        </> : null}
        {area === 'progreso' && view === 'informes' ? data.dojos.map(s => <div className="stack" key={s.dojoId}>
          {data.dojos.length > 1 ? <h3>{s.dojoName}</h3> : null}
          <FamilyReports dojoId={s.dojoId} studentId={userId}/>
        </div>) : null}
        {area === 'gestiones' && view === 'pagos' ? <>
          <h2 className="familyNavigation-contentHeading">Pagos</h2>
          {data.fees.length ? data.fees.map(fee => <MyFeeCard key={fee.dojoId} fee={fee} studentId={userId} title={data.fees.length > 1 ? `Pagos · ${fee.dojoName}` : 'Tus pagos'} />)
            : <p className="emptyHint">Tu escuela aún no tiene cobros configurados para ti.</p>}
        </> : null}
        {area === 'gestiones' && view === 'documentos' ? data.dojos.map(s => <div className="stack" key={s.dojoId}>
          {data.dojos.length > 1 ? <h3>{s.dojoName}</h3> : null}
          <StudentDocuments dojoId={s.dojoId} studentId={userId}/>
        </div>) : null}
        {area === 'gestiones' && view === 'encuestas' ? data.dojos.map(s => <div className="stack" key={s.dojoId}>
          {data.dojos.length > 1 ? <h2>{s.dojoName}</h2> : null}
          <FamilySurveys dojoId={s.dojoId}/>
        </div>) : null}
        {!data.dojos.length && area !== 'inicio' && !(area === 'gestiones' && view === 'pagos') ? <p className="emptyHint">Cuando tu profesor te vincule a una escuela, verás aquí su información.</p> : null}
      </div>
    </div>
  );
}
