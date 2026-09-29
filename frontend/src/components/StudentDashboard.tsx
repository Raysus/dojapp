import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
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
import { WEEKDAYS, slotTimeLabel } from '../platform/schedule';
import { formatContentType } from '../utils/contentType';
import { formatEventWhen } from '../utils/eventFormat';
import PageHeader from './ui/PageHeader';
import EmptyState from './ui/EmptyState';
import LoadingCard from './ui/LoadingCard';
import { IconDojo } from './icons';
import StripeDots from './StripeDots';
import MyBudoCard from './MyBudoCard';

function StudentShortcuts() {
  return (
    <nav className="studentShortcuts" aria-label="Atajos">
      <Link className="button ghost" to="/student#material">
        Material
      </Link>
      <Link className="button ghost" to="/student#examen">
        Examen
      </Link>
      <Link className="button ghost" to="/student/autorizaciones">
        Autorizaciones
      </Link>
    </nav>
  );
}

function FamilyBanner({ count }: { count: number }) {
  if (!count) return null;
  return (
    <div className="card consentBanner">
      <span>
        Eres apoderado/a de {count === 1 ? 'un alumno' : `${count} alumnos`}: revisa su avance y sus
        autorizaciones.
      </span>
      <Link className="button secondary" to="/familia">
        Mi familia
      </Link>
    </div>
  );
}

function ConsentsBanner({ pending }: { pending: number }) {
  if (!pending) return null;
  return (
    <div className="card consentBanner" role="status">
      <span>
        Tienes <strong>{pending}</strong> {pending === 1 ? 'autorización' : 'autorizaciones'} por
        responder (uso de imagen, avisos, torneos…).
      </span>
      <Link className="button" to="/student/autorizaciones">
        Responder
      </Link>
    </div>
  );
}

function ScheduleCard({ block }: { block: MyScheduleBlock | undefined }) {
  if (!block?.slots.length) return null;
  const nextSlot = block.next ? block.slots.find(s => s.id === block.next?.slotId) : null;
  const days = WEEKDAYS.map(day => ({
    ...day,
    slots: block.slots.filter(s => s.weekday === day.value),
  })).filter(day => day.slots.length);
  return (
    <div className="card">
      <h3>Horario</h3>
      {nextSlot && block.next ? (
        <p className="exam-callNotice" role="status" style={{ marginTop: 10 }}>
          Próxima clase: {formatEventWhen(block.next.date, nextSlot.startTime)} · {nextSlot.name}
        </p>
      ) : null}
      <ul className="scheduleNext" style={{ marginTop: 12, listStyle: 'none', padding: 0 }}>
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

function UpcomingEventsCard({
  events,
  id,
}: {
  events: StudentUpcomingEvent[];
  id?: string;
}) {
  if (!events.length) return null;
  return (
    <div className="card" id={id}>
      <h3>Próximos eventos</h3>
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
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function StudentDashboard() {
  const [items, setItems] = useState<StudentContentsByDojo[]>([]);
  const [eventBlocks, setEventBlocks] = useState<StudentEventsByDojo[]>([]);
  const [stats, setStats] = useState<StudentStatsByDojo[]>([]);
  const [hasMembership, setHasMembership] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statsWarning, setStatsWarning] = useState<string | null>(null);
  const [consentPending, setConsentPending] = useState(0);
  const [schedule, setSchedule] = useState<MyScheduleBlock[]>([]);
  const [childCount, setChildCount] = useState(0);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const id = location.hash.replace('#', '');
    if (!id || loading) return;
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [location.hash, loading, items, eventBlocks]);

  useEffect(() => {
    let mounted = true;

    async function load() {
      try {
        setError(null);
        setStatsWarning(null);

        const [contents, s, profile, upcoming, consents, mySchedule] = await Promise.all([
          getMyContents(),
          getMyStats().catch(() => {
            if (mounted) {
              setStatsWarning('No se pudo cargar la asistencia.');
            }
            return [] as StudentStatsByDojo[];
          }),
          getMyProfile().catch(() => null),
          getMyUpcomingEvents().catch(() => [] as StudentEventsByDojo[]),
          getMyConsents().catch(() => []),
          getMySchedule().catch(() => [] as MyScheduleBlock[]),
        ]);

        if (!mounted) return;

        setSchedule(mySchedule);
        setChildCount(profile?.children ?? 0);
        setItems(contents);
        setStats(s);
        setEventBlocks(upcoming);
        setConsentPending(consents.reduce((acc, b) => acc + b.pendingCount, 0));
        setHasMembership(
          (profile?.dojos?.length ?? 0) > 0 || contents.length > 0 || upcoming.length > 0,
        );
      } catch (e) {
        if (!mounted) return;
        setError(getNetworkErrorMessage(e) ?? 'No se pudieron cargar tus contenidos.');
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void load();

    const onFocus = () => {
      void getMyContents()
        .then(contents => {
          if (mounted) setItems(contents);
        })
        .catch(() => undefined);
      void getMyStats()
        .then(s => {
          if (mounted) {
            setStats(s);
            setStatsWarning(null);
          }
        })
        .catch(() => undefined);
      void getMyUpcomingEvents()
        .then(upcoming => {
          if (mounted) setEventBlocks(upcoming);
        })
        .catch(() => undefined);
    };
    window.addEventListener('focus', onFocus);

    return () => {
      mounted = false;
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const eventosDojoId = eventBlocks.find(block => block.events.length)?.dojoId ?? null;

  if (loading) return <LoadingCard message="Cargando tus contenidos…" />;
  if (error) {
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

  if (!items.length && !eventBlocks.length) {
    return (
      <div className="stack">
        <PageHeader
          title="Mi entrenamiento"
          subtitle={
            hasMembership
              ? 'Tu escuela aún no tiene grado o contenidos disponibles.'
              : 'Aún no tienes una escuela asignada.'
          }
        />
        <EmptyState
          icon={<IconDojo />}
          title={hasMembership ? 'Sin contenidos disponibles' : 'Sin escuela asignada'}
          description={
            hasMembership
              ? 'Pide a tu profesor que te asigne un grado o publique material para tu nivel.'
              : 'Pide a tu profesor o a un administrador que te asigne a una escuela y un grado. Cuando lo hagan, verás aquí tus contenidos.'
          }
        />
        <div id="eventos" />
        <div id="examen" />
        <div id="material" />
        <StudentShortcuts />
        <ConsentsBanner pending={consentPending} />
        <FamilyBanner count={childCount} />
        <div className="row">
          <Link className="button secondary" to="/account">
            Completar mis datos
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <PageHeader
        title="Mi entrenamiento"
        subtitle="El material de tu grado y los próximos eventos de tu escuela. El de más adelante no aparece hasta que tu profesor lo habilite o apruebes el examen."
        action={
          <Link className="button secondary" to="/account">
            Mis datos
          </Link>
        }
      />

      <StudentShortcuts />
      {eventosDojoId ? null : <div id="eventos" />}

      <ConsentsBanner pending={consentPending} />
      <FamilyBanner count={childCount} />

      {statsWarning ? (
        <div className="alert error" role="status">
          {statsWarning}
        </div>
      ) : null}

      {items.map((block, index) => {
        const dojoStats = stats.find(s => s.dojoId === block.dojoId);
        const dojoEvents = eventBlocks.find(row => row.dojoId === block.dojoId)?.events ?? [];
        const first = index === 0;

        return (
          <section key={block.dojoId} className="stack" id={first ? 'examen' : undefined}>
            <div className="card">
              <div className="dojo-cardHeader">
                <div className="dojo-cardTitle">
                  <span className="dojo-cardIcon" aria-hidden="true">
                    <IconDojo />
                  </span>
                  <div>
                    <h2>{block.dojoName}</h2>
                    <p className="muted">Grado: {block.grade}</p>
                    {dojoStats?.stripes?.max ? (
                      <StripeDots count={dojoStats.stripes.count} max={dojoStats.stripes.max} />
                    ) : null}
                    {dojoStats?.nextGrade && !dojoStats.examCall?.called ? (
                      <p className="muted">
                        {dojoStats.nextGrade.requirementsMet
                          ? `Cumples los requisitos para rendir ${dojoStats.nextGrade.name}.`
                          : `Para rendir ${dojoStats.nextGrade.name}: ${dojoStats.nextGrade.gaps.join(' · ').toLowerCase()}.`}
                      </p>
                    ) : null}
                    {dojoStats?.examCall?.called ? (
                      <p className="exam-callNotice" role="status">
                        Estás llamado a examen
                        {dojoStats.examCall.targetGrade
                          ? ` (${dojoStats.examCall.targetGrade})`
                          : ''}
                      </p>
                    ) : null}
                    {dojoStats ? (
                      <p className="muted">
                        Asistencia: {dojoStats.attendance.attendedClasses}/
                        {dojoStats.attendance.totalClasses} clases (
                        {dojoStats.attendance.percentage}%)
                      </p>
                    ) : null}
                    {dojoStats?.gradeHistory?.length ? (
                      <ul className="timeline compact">
                        {dojoStats.gradeHistory.slice(0, 4).map(row => (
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
                    ) : null}
                  </div>
                </div>
              </div>
            </div>

            <ScheduleCard block={schedule.find(row => row.dojoId === block.dojoId)} />

            <UpcomingEventsCard
              events={dojoEvents}
              id={block.dojoId === eventosDojoId ? 'eventos' : undefined}
            />

            <div className="card" id={first ? 'material' : undefined}>
              <h3>Contenidos</h3>
              {block.contents.length === 0 ? (
                <EmptyState
                  icon={<IconDojo />}
                  title="Sin contenidos en esta escuela"
                  description="Cuando tu profesor publique material para tu grado, aparecerá aquí."
                />
              ) : (
                <ul className="content-list" style={{ marginTop: 14 }}>
                  {block.contents.map(c => (
                    <li key={c.id}>
                      <button
                        type="button"
                        className="listAction content-item unlocked"
                        onClick={() => navigate(`/dojos/${block.dojoId}/contents/${c.id}`)}
                      >
                        <span className="content-listItem">
                          <span className="content-listItemMain">
                            <span className="content-listItemTitle">{c.title}</span>
                            <span className="content-listItemMeta">
                              {c.gradeId ? 'Por grado' : 'Global'}
                            </span>
                          </span>
                          <span className="content-typeBadge">{formatContentType(c.type)}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        );
      })}

      {eventBlocks
        .filter(block => !items.some(item => item.dojoId === block.dojoId))
        .map(block => (
          <section key={block.dojoId} className="stack">
            <div className="card">
              <div className="dojo-cardHeader">
                <div className="dojo-cardTitle">
                  <span className="dojo-cardIcon" aria-hidden="true">
                    <IconDojo />
                  </span>
                  <div>
                    <h2>{block.dojoName}</h2>
                  </div>
                </div>
              </div>
            </div>
            <UpcomingEventsCard
              events={block.events}
              id={block.dojoId === eventosDojoId ? 'eventos' : undefined}
            />
          </section>
        ))}

      <MyBudoCard />
    </div>
  );
}
