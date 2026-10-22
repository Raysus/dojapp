import SchoolAnnouncements from './SchoolAnnouncements';
import MonthlyOverview from './MonthlyOverview';
import ClassPreparation from './ClassPreparation';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  createDojoContent,
  getContentPublishOptions,
  type ContentPublishOptions,
  createDojoEvent,
  deleteDojoEvent,
  getMyDojos,
  getDojoGrades,
  getDojoContents,
  getDojoEvents,
  updateDojoEvent,
  type DojoEvent,
} from '../services/dojos.service';
import {
  addStudentToDojo,
  getStudentsByDojo,
  type DojoStudentListItem,
} from '../services/students.service';
import { getDojoProgressMetrics, type DojoProgressMetric } from '../services/professor.service';
import { getDojoConsents } from '../services/consents.service';
import { getFeesStatus } from '../services/fees.service';
import { getSchoolPage } from '../services/schoolPage.service';
import { getDojoSchedule, type ClassSlot } from '../services/schedule.service';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { professorDojoPath } from '../platform/routes';
import { getCurrentDojo, setCurrentDojo } from '../platform/currentDojo';
import { slotsForDate } from '../platform/schedule';
import { formatEventWhen, isUpcomingEvent, todayInChile } from '../utils/eventFormat';
import { formatContentType } from '../utils/contentType';
import PageHeader from './ui/PageHeader';
import EmptyState from './ui/EmptyState';
import LoadingCard from './ui/LoadingCard';
import {
  IconBelt,
  IconBook,
  IconCalendar,
  IconCheck,
  IconClipboard,
  IconClock,
  IconDojo,
  IconFlag,
  IconMedal,
  IconPlay,
  IconRefresh,
  IconSwap,
  IconUser,
  IconUsers,
  IconWallet,
} from './icons';
import StripeDots from './StripeDots';
import ProfessorTaskInbox from './ProfessorTaskInbox';
import FamilyShortcut from './FamilyShortcut';
import SetupChecklist from './SetupChecklist';
import EmailVerifyNotice from './EmailVerifyNotice';
import { ActionRow, SectionTitle, Sheet, Tile, TileGroup } from './AppUi';
import SchoolToolsDirectory from './SchoolToolsDirectory';
import '../styles/sensei-dashboard.css';
import { initialsOf } from './initials';
import type { BillingUsage } from '../services/billing.service';
import { apiErrorMessage } from '../utils/apiError';
import { formatRut, normalizeRut } from '../utils/rut';

type Grade = { id: string; name: string; order: number };
type Content = {
  id: string;
  title: string;
  type: string;
  gradeId: string | null;
  dojoId?: string | null;
  organizationId?: string | null;
  staffOnly?: boolean;
};

function contentAudience(c: Content) {
  const where = c.dojoId ? 'Esta escuela' : c.organizationId ? 'Organización' : 'Todo el estilo';
  return c.staffOnly ? `${where} · Solo profesores` : where;
}
type Dojo = {
  id: string;
  name: string;
  myRole?: 'PROFESSOR' | 'INSTRUCTOR';
  billing?: BillingUsage | null;
};

type Section = 'inicio' | 'clases' | 'alumnos' | 'finanzas' | 'material' | 'eventos' | 'herramientas';

const SECTIONS: Array<{ key: Section; label: string; slug: string }> = [
  { key: 'inicio', label: 'Inicio', slug: '' },
  { key: 'clases', label: 'Clases', slug: 'clases' },
  { key: 'alumnos', label: 'Alumnos', slug: 'alumnos' },
  { key: 'finanzas', label: 'Finanzas', slug: 'finanzas' },
  { key: 'material', label: 'Material', slug: 'material' },
  { key: 'eventos', label: 'Eventos', slug: 'eventos' },
  { key: 'herramientas', label: 'Más', slug: 'herramientas' },
];

function sectionPath(dojoId: string, key: Section) {
  const slug = SECTIONS.find(s => s.key === key)?.slug;
  return slug ? `${professorDojoPath(dojoId)}/${slug}` : professorDojoPath(dojoId);
}

type RosterFilter = 'todos' | 'listos' | 'convocados' | 'inactivos' | 'sinImagen';

const ROSTER_FILTERS: Array<{ key: RosterFilter; label: string }> = [
  { key: 'todos', label: 'Todos' },
  { key: 'listos', label: 'Listos' },
  { key: 'convocados', label: 'Convocados' },
  { key: 'inactivos', label: 'Inactivos' },
  { key: 'sinImagen', label: 'Sin imagen' },
];

const emptyStudentForm = {
  accessMode: "INDEPENDENT" as "MANAGED" | "SHARED" | "INDEPENDENT",
  birthDate: "",
  guardianName: "",
  guardianEmail: "",
  guardianRelation: "",
  name: "",
  email: "",
  rut: "",
  password: "",
  gradeId: "",
  tutorOk: false,
};

const emptyContentForm = {
  title: '',
  type: 'TEXT' as 'PDF' | 'VIDEO' | 'TEXT' | 'LINK',
  url: '',
  body: '',
  gradeId: '',
  scope: 'DOJO' as 'DOJO' | 'ORGANIZATION',
  staffOnly: false,
};

const emptyEventForm = {
  title: '',
  body: '',
  date: '',
  time: '',
  place: '',
};

export default function ProfessorDashboard() {
  const { dojoId: routeDojoId, section: routeSection } = useParams<{
    dojoId?: string;
    section?: string;
  }>();
  const [dojos, setDojos] = useState<Dojo[]>([]);
  const [students, setStudents] = useState<DojoStudentListItem[]>([]);
  const [roster, setRoster] = useState<DojoProgressMetric[]>([]);
  const [noPublishIds, setNoPublishIds] = useState<Set<string>>(new Set());
  const [feesMissing, setFeesMissing] = useState(false);
  const [newTrials, setNewTrials] = useState(0);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [contents, setContents] = useState<Content[]>([]);
  const [publishOrg, setPublishOrg] = useState<ContentPublishOptions['organization']>(null);
  const [events, setEvents] = useState<DojoEvent[]>([]);
  const [slots, setSlots] = useState<ClassSlot[]>([]);
  const [loadingDojos, setLoadingDojos] = useState(true);
  const [dojoLoadError, setDojoLoadError] = useState<string | null>(null);
  const [dojoLoadAttempt, setDojoLoadAttempt] = useState(0);
  const [loadingDojoData, setLoadingDojoData] = useState(false);
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [showAddContent, setShowAddContent] = useState(false);
  const [showEventForm, setShowEventForm] = useState(false);
  const [studentForm, setStudentForm] = useState(emptyStudentForm);
  const [contentForm, setContentForm] = useState(emptyContentForm);
  const [eventForm, setEventForm] = useState(emptyEventForm);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [savingStudent, setSavingStudent] = useState(false);
  const [savingContent, setSavingContent] = useState(false);
  const [savingEvent, setSavingEvent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>('todos');
  const navigate = useNavigate();
  const location = useLocation();
  const [showSetup, setShowSetup] = useState(false);

  const selectedDojo = routeDojoId ?? null;
  const section = (SECTIONS.find(s => s.slug === (routeSection ?? ''))?.key ??
    null) as Section | null;
  const selectedDojoRow = dojos.find(d => d.id === selectedDojo) ?? null;
  const selectedDojoName = selectedDojoRow?.name;
  const selectedBilling = selectedDojoRow?.billing ?? null;
  const leadsSchool = selectedDojoRow?.myRole !== 'INSTRUCTOR';
  const inactiveCount = roster.filter(m => m.inactive).length;
  const readyCount = roster.filter(m => m.readyForExam && !m.examCalled).length;
  const calledCount = roster.filter(m => m.examCalled).length;
  const upcomingEvents = events.filter(e => isUpcomingEvent(e.date));
  const pastEvents = events.filter(e => !isUpcomingEvent(e.date));
  const todaySlots = slotsForDate(slots, todayInChile());
  useEffect(() => {
    setShowSetup(section === 'herramientas' && location.hash === '#configuracion');
  }, [section, selectedDojo, location.hash]);

  useEffect(() => {
    let mounted = true;
    setLoadingDojos(true);
    setDojoLoadError(null);
    getMyDojos()
      .then((rows: Dojo[]) => {
        if (!mounted) return;
        setDojos(rows);
        const remembered = getCurrentDojo();
        if (remembered && !rows.some(d => d.id === remembered.id)) setCurrentDojo(null);
      })
      .catch((error: unknown) => {
        if (mounted) setDojoLoadError(getNetworkErrorMessage(error) ?? 'No pudimos cargar tus escuelas. Inténtalo nuevamente.');
      })
      .finally(() => { if (mounted) setLoadingDojos(false); });
    return () => { mounted = false; };
  }, [dojoLoadAttempt]);

  useEffect(() => {
    if (selectedDojo && selectedDojoName) {
      setCurrentDojo({ id: selectedDojo, name: selectedDojoName });
    }
  }, [selectedDojo, selectedDojoName]);

  useEffect(() => {
    setFormError(null);
    setFormSuccess(null);
  }, [section]);

  useEffect(() => {
    if (!selectedDojo) {
      setStudents([]);
      setRoster([]);
      setGrades([]);
      setContents([]);
      setEvents([]);
      setSlots([]);
      setShowAddStudent(false);
      setShowAddContent(false);
      setShowEventForm(false);
      setEditingEventId(null);
      setFormError(null);
      setFormSuccess(null);
      return;
    }

    let mounted = true;
    setNoPublishIds(new Set());
    setFeesMissing(false);
    setNewTrials(0);
    getFeesStatus(selectedDojo)
      .then(status => mounted && setFeesMissing(!status.configured))
      .catch(() => undefined);
    getSchoolPage(selectedDojo)
      .then(page => mounted && setNewTrials(page.newTrials))
      .catch(() => undefined);
    getDojoConsents(selectedDojo)
      .then(overview => {
        if (!mounted) return;
        setNoPublishIds(
          new Set(overview.students.filter(s => !s.canPublishImage).map(s => s.userId)),
        );
      })
      .catch(() => undefined);
    getDojoSchedule(selectedDojo)
      .then(rows => mounted && setSlots(rows ?? []))
      .catch(() => undefined);
    setPublishOrg(null);
    getContentPublishOptions(selectedDojo)
      .then(options => mounted && setPublishOrg(options.organization))
      .catch(() => undefined);

    async function load() {
      setLoadingDojoData(true);
      setFormError(null);
      try {
        const [studentsRes, gradesRes, contentsRes, eventsRes, rosterRes] = await Promise.all([
          getStudentsByDojo(selectedDojo!),
          getDojoGrades(selectedDojo!),
          getDojoContents(selectedDojo!),
          getDojoEvents(selectedDojo!).catch(() => [] as DojoEvent[]),
          getDojoProgressMetrics(selectedDojo!).catch(() => [] as DojoProgressMetric[]),
        ]);
        if (!mounted) return;
        setStudents(studentsRes ?? []);
        setRoster(rosterRes ?? []);
        setGrades(gradesRes ?? []);
        setContents(contentsRes ?? []);
        setEvents(eventsRes ?? []);
        setStudentForm(prev => ({
          ...prev,
          gradeId: prev.gradeId || gradesRes?.[0]?.id || '',
        }));
      } catch (e) {
        if (!mounted) return;
        setFormError(
          getNetworkErrorMessage(e) ?? 'No se pudo cargar la información de la escuela.',
        );
      } finally {
        if (mounted) setLoadingDojoData(false);
      }
    }

    void load();
    return () => {
      mounted = false;
    };
  }, [selectedDojo]);

  const groupedContents = useMemo(() => {
    const globals = (contents ?? []).filter(c => !c.gradeId);
    const byGrade = (grades ?? [])
      .slice()
      .sort((a, b) => a.order - b.order)
      .map(g => ({
        grade: g,
        items: (contents ?? []).filter(c => c.gradeId === g.id),
      }))
      .filter(group => group.items.length > 0);

    return { globals, byGrade };
  }, [contents, grades]);

  const metricsById = useMemo(() => new Map(roster.map(m => [m.userId, m])), [roster]);

  const visibleStudents = useMemo(() => {
    const term = search.trim().toLowerCase();
    return students.filter(student => {
      const m = metricsById.get(student.id);
      if (rosterFilter === 'listos' && !(m?.readyForExam && !m.examCalled)) return false;
      if (rosterFilter === 'convocados' && !m?.examCalled) return false;
      if (rosterFilter === 'inactivos' && !m?.inactive) return false;
      if (rosterFilter === 'sinImagen' && !noPublishIds.has(student.id)) return false;
      if (!term) return true;
      return [student.name, student.email, student.grade?.name]
        .filter(Boolean)
        .some(value => value!.toLowerCase().includes(term));
    });
  }, [students, metricsById, rosterFilter, noPublishIds, search]);

  const refreshDojo = async () => {
    if (!selectedDojo) return;
    setLoadingDojoData(true);
    try {
      const [studentsRes, gradesRes, contentsRes, eventsRes, rosterRes, dojosRes] =
        await Promise.all([
          getStudentsByDojo(selectedDojo),
          getDojoGrades(selectedDojo),
          getDojoContents(selectedDojo),
          getDojoEvents(selectedDojo).catch(() => [] as DojoEvent[]),
          getDojoProgressMetrics(selectedDojo).catch(() => [] as DojoProgressMetric[]),
          getMyDojos(),
        ]);
      setStudents(studentsRes ?? []);
      setRoster(rosterRes ?? []);
      setGrades(gradesRes ?? []);
      setContents(contentsRes ?? []);
      setEvents(eventsRes ?? []);
      setDojos(dojosRes ?? []);
    } finally {
      setLoadingDojoData(false);
    }
  };

  const onAddStudent = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDojo || !studentForm.gradeId) return;

    if (!studentForm.tutorOk) {
      setFormError(
        'Confirma que tienes autorización del tutor o del propio alumno (si es mayor de edad) antes de crear la cuenta.',
      );
      setFormSuccess(null);
      return;
    }

    const rut = normalizeRut(studentForm.rut);
    if (!rut) {
      setFormError('El RUT no es válido. Revisa el número y el dígito verificador.');
      setFormSuccess(null);
      return;
    }

    setSavingStudent(true);
    setFormError(null);
    setFormSuccess(null);
    try {
      const created = await addStudentToDojo(selectedDojo, {
        name: studentForm.name.trim(),
        email: studentForm.email.trim(),
        rut,
        password: studentForm.password || undefined,
        gradeId: studentForm.gradeId,
        accessMode: studentForm.accessMode,
        birthDate: studentForm.birthDate,
        guardian:
          studentForm.accessMode !== "INDEPENDENT"
            ? {
                name: studentForm.guardianName.trim(),
                email: studentForm.guardianEmail.trim(),
                relation: studentForm.guardianRelation.trim() || undefined,
                password: studentForm.password || undefined,
              }
            : undefined,
      });
      setStudentForm({
        ...emptyStudentForm,
        gradeId: grades[0]?.id ?? '',
      });
      setShowAddStudent(false);
      setFormSuccess(
        created.invitation === 'sent'
          ? `Alumno agregado. Le enviamos un correo a ${created.email} para que cree su contraseña.`
          : created.invitation === 'failed'
          ? 'Alumno agregado, pero el correo de invitación no salió. Reenvíalo desde su ficha.'
          : studentForm.password
          ? 'Alumno agregado. Al entrar por primera vez deberá cambiar la contraseña temporal.'
          : 'Alumno agregado.',
      );
      await refreshDojo();
    } catch (err) {
      setFormError(
        getNetworkErrorMessage(err) ?? apiErrorMessage(err) ?? 'No se pudo agregar el alumno.',
      );
    } finally {
      setSavingStudent(false);
    }
  };

  const onAddContent = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDojo) return;

    if (
      (contentForm.type === 'LINK' || contentForm.type === 'PDF' || contentForm.type === 'VIDEO') &&
      !contentForm.url.trim()
    ) {
      setFormError(`La URL es obligatoria para contenidos de tipo ${contentForm.type}.`);
      setFormSuccess(null);
      return;
    }

    setSavingContent(true);
    setFormError(null);
    setFormSuccess(null);
    try {
      await createDojoContent(selectedDojo, {
        title: contentForm.title.trim(),
        type: contentForm.type,
        url: contentForm.url.trim() || undefined,
        body: contentForm.body.trim() || undefined,
        gradeId: contentForm.gradeId || undefined,
        scope: publishOrg ? contentForm.scope : 'DOJO',
        staffOnly: contentForm.staffOnly,
      });
      setContentForm(emptyContentForm);
      setShowAddContent(false);
      setFormSuccess('Material publicado.');
      await refreshDojo();
    } catch (err) {
      setFormError(
        getNetworkErrorMessage(err) ?? apiErrorMessage(err) ?? 'No se pudo crear el contenido.',
      );
    } finally {
      setSavingContent(false);
    }
  };

  const openEventForm = (event?: DojoEvent) => {
    setShowAddStudent(false);
    setShowAddContent(false);
    setFormError(null);
    if (event) {
      setEditingEventId(event.id);
      setEventForm({
        title: event.title,
        body: event.body,
        date: event.date,
        time: event.time ?? '',
        place: event.place ?? '',
      });
    } else {
      setEditingEventId(null);
      setEventForm({ ...emptyEventForm, date: todayInChile() });
    }
    setShowEventForm(true);
  };

  const closeEventForm = useCallback(() => {
    setShowEventForm(false);
    setEditingEventId(null);
    setEventForm(emptyEventForm);
  }, []);

  const closeStudentForm = useCallback(() => setShowAddStudent(false), []);
  const closeContentForm = useCallback(() => setShowAddContent(false), []);

  const onSaveEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDojo) return;
    const title = eventForm.title.trim();
    if (!title || !eventForm.date) {
      setFormError('Título y fecha son obligatorios.');
      return;
    }

    setSavingEvent(true);
    setFormError(null);
    setFormSuccess(null);
    const payload = {
      title,
      body: eventForm.body.trim(),
      date: eventForm.date,
      time: eventForm.time.trim(),
      place: eventForm.place.trim(),
    };
    try {
      if (editingEventId) {
        await updateDojoEvent(selectedDojo, editingEventId, payload);
        setFormSuccess('Evento actualizado.');
      } else {
        await createDojoEvent(selectedDojo, payload);
        setFormSuccess('Evento publicado. El alumno lo ve en próximos eventos.');
      }
      closeEventForm();
      await refreshDojo();
    } catch (err: unknown) {
      setFormError(
        getNetworkErrorMessage(err) ?? apiErrorMessage(err) ?? 'No se pudo guardar el evento.',
      );
    } finally {
      setSavingEvent(false);
    }
  };

  const onDeleteEvent = async (event: DojoEvent) => {
    if (!selectedDojo) return;
    if (!window.confirm(`¿Eliminar “${event.title}”?`)) return;
    setFormError(null);
    setFormSuccess(null);
    try {
      await deleteDojoEvent(selectedDojo, event.id);
      if (editingEventId === event.id) closeEventForm();
      setFormSuccess('Evento eliminado.');
      await refreshDojo();
    } catch (err: unknown) {
      setFormError(getNetworkErrorMessage(err) ?? 'No se pudo eliminar el evento.');
    }
  };

  if (loadingDojos) return <LoadingCard message="Cargando escuelas…" />;
  if (dojoLoadError) return (
    <div className="screen">
      <EmptyState
        icon={<IconDojo />}
        title="No pudimos cargar tus escuelas"
        description={dojoLoadError}
        action={<button className="button" type="button" onClick={() => setDojoLoadAttempt(attempt => attempt + 1)}>Reintentar</button>}
      />
    </div>
  );

  if (!selectedDojo) {
    if (dojos.length === 1) return <Navigate to={professorDojoPath(dojos[0].id)} replace />;
    const lastId = getCurrentDojo()?.id;
    return (
      <div className="screen">
        <PageHeader
          title="Mis escuelas"
          subtitle="Elige la escuela con la que vas a trabajar. La recordamos para la próxima vez."
        />
        {dojos.length === 0 ? (
          <EmptyState
            icon={<IconDojo />}
            title="No tienes escuelas asignadas"
            description="Si eres el sensei, crea tu escuela aquí mismo. Si das clases en otra, pide a su sensei que te agregue como instructor."
            action={
              <Link className="button" to="/crear-escuela">
                Crear mi escuela
              </Link>
            }
          />
        ) : (
          <div className="actionList">
            {dojos.map(dojo => (
              <ActionRow
                key={dojo.id}
                to={professorDojoPath(dojo.id)}
                icon={<IconDojo />}
                tone={dojo.id === lastId ? 'gold' : 'default'}
                title={dojo.name}
                detail={[
                  dojo.id === lastId ? 'Última abierta' : null,
                  dojo.billing
                    ? `Plan ${dojo.billing.planName} · ${dojo.billing.used}${
                        dojo.billing.cap != null ? `/${dojo.billing.cap}` : ''
                      } alumnos`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
            ))}
          </div>
        )}
        <FamilyShortcut />
      </div>
    );
  }

  if (!selectedDojoRow) {
    return (
      <div className="screen">
        <EmptyState
          icon={<IconDojo />}
          title="No encontramos esta escuela"
          description="Puede que ya no estés asignado a ella."
        />
        <Link className="button block" to="/professor">
          Ver mis escuelas
        </Link>
      </div>
    );
  }

  if (!section) return <Navigate to={professorDojoPath(selectedDojo)} replace />;

  const dojoBase = `/dojos/${selectedDojo}`;
  const canSwitch = dojos.length > 1;

  const messages = (
    <>
      {formError ? <div className="alert error">{formError}</div> : null}
      {formSuccess ? <div className="alert success">{formSuccess}</div> : null}
    </>
  );

  const addStudentButton = (
    <button
      className="button small"
      type="button"
      onClick={() => {
        setShowAddStudent(true);
        setFormError(null);
      }}
      disabled={loadingDojoData || grades.length === 0 || !!selectedBilling?.atCap}
    >
      + Alumno
    </button>
  );

  const studentActions = (
    <div className="formActions">
      {leadsSchool ? (
        <Link
          className="button small secondary"
          to={`${dojoBase}/inscripciones`}
        >
          Inscripciones
        </Link>
      ) : null}
      {grades.length > 0 && !selectedBilling?.atCap ? (
        <Link className="button small secondary" to={`${dojoBase}/importar-alumnos`}>
          Importar
        </Link>
      ) : null}
      {addStudentButton}
    </div>
  );

  const studentPills = (student: DojoStudentListItem) => {
    const m = metricsById.get(student.id);
    const noPublish = noPublishIds.has(student.id);
    if (!m && !noPublish) return null;
    return (
      <span className="student-pills">
        {m?.examCalled ? (
          <span className="pill pill-exam">Convocado</span>
        ) : m?.readyForExam ? (
          <span className="pill pill-ready">Listo</span>
        ) : m?.requirementGaps?.length ? (
          <span className="pill" title={m.requirementGaps.join(' · ')}>
            {m.requirementGaps[0]}
          </span>
        ) : null}
        {m?.inactive ? <span className="pill pill-inactive">Inactivo</span> : null}
        {noPublish ? (
          <span
            className="pill pill-consent-DENIED"
            title="Sin autorización vigente para publicar su imagen en redes o sitio web"
          >
            No publicar imagen
          </span>
        ) : null}
      </span>
    );
  };

  const schoolAlerts = (
    <section className="senseiPending card stack" aria-label="Pendientes de la escuela">
      <SectionTitle>Requiere tu atención</SectionTitle>
      <ProfessorTaskInbox key={selectedDojo} dojoId={selectedDojo} professor={selectedDojoRow?.myRole === 'PROFESSOR'} compact />
      <div className="actionList">
        {selectedBilling?.status === 'PAST_DUE' ? <ActionRow to={leadsSchool ? `${dojoBase}/plan` : undefined} icon={<IconWallet />} tone="strike" title="Revisar el pago del plan" detail={leadsSchool ? 'Consulta el estado de tu suscripción.' : 'Avísale al profesor responsable.'} /> : null}
        {selectedBilling?.atCap ? <ActionRow to={leadsSchool ? `${dojoBase}/plan` : undefined} icon={<IconUsers />} title="Cupo de alumnos completo" detail={leadsSchool ? 'Revisa el plan antes de agregar alumnos.' : 'Avísale al profesor responsable.'} /> : null}
        {leadsSchool && feesMissing ? <ActionRow to={`${dojoBase}/mensualidades`} icon={<IconWallet />} title="Define la mensualidad" detail="Configura los valores y convenios de tu escuela." /> : null}
        {leadsSchool && newTrials ? <ActionRow to={`${dojoBase}/pagina`} icon={<IconUser />} title={`${newTrials} ${newTrials === 1 ? 'consulta' : 'consultas'} de clase de prueba`} detail="Contacta a las familias para coordinar." /> : null}
      </div>
    </section>
  );

  const homeSection = (
    <>
      <section className="heroCard senseiHero" aria-label="Resumen de la escuela">
        <div>
          <span className="heroKicker">Tu jornada</span>
          <h2 className="heroTitle">{selectedDojoName}</h2>
          <p>Prepara la clase, registra la asistencia y revisa lo pendiente.</p>
        </div>
        <div className="heroMeta">
          <Link className="heroChip" to={sectionPath(selectedDojo, 'clases')}><IconClock /> {todaySlots.length ? `${todaySlots.length} ${todaySlots.length === 1 ? 'clase' : 'clases'} en el horario habitual de hoy` : 'Consultar próximas clases'}</Link>
        </div>
        <div className="heroActions">
          <Link className="button gold large" to={`${dojoBase}/attendance`}><IconCheck /> Pasar lista</Link>
          <Link className="button onInk large" to={`${dojoBase}/attendance?tatami=1`}><IconPlay /> Modo tatami</Link>
        </div>
        <div className="heroStats">
          <Link to={sectionPath(selectedDojo, 'alumnos')} className="heroStat"><span className="heroStatValue">{loadingDojoData ? '…' : students.length}</span><span className="heroStatLabel">Alumnos</span></Link>
          <Link to={`${dojoBase}/exams`} className="heroStat"><span className="heroStatValue">{loadingDojoData ? '…' : calledCount}</span><span className="heroStatLabel">Convocados a examen</span></Link>
          <Link to={`${dojoBase}/seguimiento`} className="heroStat"><span className="heroStatValue">{loadingDojoData ? '…' : inactiveCount}</span><span className="heroStatLabel">Por acompañar</span></Link>
        </div>
      </section>
      {leadsSchool ? <EmailVerifyNotice /> : null}
      {leadsSchool && !loadingDojoData && (!students.length || !slots.length) ? <ActionRow to={`${sectionPath(selectedDojo, 'herramientas')}#configuracion`} icon={<IconDojo />} title="Prepara tu escuela" detail="Revisa el horario, los alumnos y la configuración inicial." tone="gold" /> : null}
      <div className="senseiDayGrid">
        <ClassPreparation key={selectedDojo} dojoId={selectedDojo} slots={slots} students={students} materials={contents} materialsReady={!loadingDojoData && !formError} />
        {schoolAlerts}
      </div>
      <SchoolAnnouncements key={selectedDojo} dojoId={selectedDojo} manage={leadsSchool} />
      {upcomingEvents.length ? <section className="stack" style={{ gap: 10 }}>
        <SectionTitle action={<Link to={sectionPath(selectedDojo, 'eventos')}>Ver actividades</Link>}>Próximas actividades</SectionTitle>
        <div className="actionList">{upcomingEvents.slice(0, 2).map(event => <ActionRow key={event.id} to={sectionPath(selectedDojo, 'eventos')} icon={<IconFlag />} title={event.title} detail={`${formatEventWhen(event.date, event.time)}${event.place ? ` · ${event.place}` : ''}`} />)}</div>
      </section> : null}
      <FamilyShortcut />
    </>
  );

  const classesSection = (
    <>
      <div className="senseiSectionIntro"><h2>Clases y enseñanza</h2><p className="muted">Prepara el entrenamiento y encuentra lo necesario para la jornada.</p></div>
      <ClassPreparation key={selectedDojo} dojoId={selectedDojo} slots={slots} students={students} materials={contents} materialsReady={!loadingDojoData && !formError} />
      <TileGroup title="Organizar las clases">
        <Tile to={`${dojoBase}/attendance`} icon={<IconCheck />} label="Asistencia" hint="Lista y cierre de clase" tone="gold" />
        <Tile to={`${dojoBase}/horario`} icon={<IconCalendar />} label="Horario y grupos" hint="Días, horas y cupos" />
        <Tile to={`${dojoBase}/planes-de-clase`} icon={<IconClipboard />} label="Planes de clase" hint="Preparar cada sesión" />
        <Tile to={`${dojoBase}/gestion/ciclos`} icon={<IconCalendar />} label="Ciclos de entrenamiento" hint="Planificar varias semanas" />
      </TileGroup>
      <TileGroup title="Enseñar y evaluar">
        <Tile to={sectionPath(selectedDojo, 'material')} icon={<IconBook />} label="Material de estudio" hint="Documentos, videos y apuntes" />
        <Tile to={`${dojoBase}/exams`} icon={<IconMedal />} label="Exámenes" hint="Convocatorias, práctica y teoría" badge={calledCount || null} />
        <Tile to={`${dojoBase}/grados`} icon={<IconBelt />} label="Grados y requisitos" hint="Preparación para el ascenso" />
        <Tile to={sectionPath(selectedDojo, 'eventos')} icon={<IconFlag />} label="Actividades" hint="Eventos y seminarios" />
      </TileGroup>
    </>
  );

  const financesSection = (
    <>
      <div className="senseiSectionIntro"><h2>Finanzas de la escuela</h2><p className="muted">Consulta cobros, registra movimientos y revisa el presupuesto.</p></div>
      <div className="actionList">
        <ActionRow to={`${dojoBase}/mensualidades`} icon={<IconWallet />} title="Mensualidades y pagos" detail="Saldos, convenios y pagos de las familias." />
        <ActionRow to={`${dojoBase}/finance`} icon={<IconClipboard />} title="Caja" detail="Ingresos, gastos y movimientos registrados." />
        <ActionRow to={`${dojoBase}/gestion/presupuestos`} icon={<IconWallet />} title="Presupuestos" detail="Comparar lo planificado con lo realizado." />
        {leadsSchool ? <ActionRow to={`${dojoBase}/gestion/sedes`} icon={<IconDojo />} title="Comparar escuelas" detail="Matrícula, asistencia y cifras de tus escuelas." /> : null}
      </div>
      {leadsSchool ? <MonthlyOverview key={selectedDojo} dojoId={selectedDojo} /> : null}
    </>
  );

  const studentsSection = (
    <>
      <SectionTitle action={studentActions}>
        {students.length} {students.length === 1 ? 'alumno' : 'alumnos'}
      </SectionTitle>
      {selectedBilling ? (
        <p className="muted" style={{ marginTop: -10, fontSize: 13 }}>
          Plan {selectedBilling.planName} · {selectedBilling.used}
          {selectedBilling.cap != null ? ` / ${selectedBilling.cap}` : ''} alumnos activos
        </p>
      ) : null}
      {selectedBilling?.atCap ? (
        <p className="alert error">
          Cupo completo.{' '}
          <Link className="link" to={`${dojoBase}/plan`}>
            Sube de plan
          </Link>{' '}
          para agregar más alumnos.
        </p>
      ) : null}

      <div className="rosterSearch">
        <input
          className="input"
          type="search"
          placeholder="Buscar por nombre, correo o grado"
          value={search}
          onChange={e => setSearch(e.target.value)}
          aria-label="Buscar alumno"
        />
        <div className="rosterFilters" role="group" aria-label="Filtrar alumnos">
          {ROSTER_FILTERS.map(f => (
            <button
              key={f.key}
              type="button"
              className={`filterChip${rosterFilter === f.key ? ' active' : ''}`}
              aria-pressed={rosterFilter === f.key}
              onClick={() => setRosterFilter(f.key)}
            >
              {f.label}{f.key === 'listos' ? ` (${readyCount})` : f.key === 'convocados' ? ` (${calledCount})` : f.key === 'inactivos' ? ` (${inactiveCount})` : ''}
            </button>
          ))}
        </div>
      </div>

      {loadingDojoData ? (
        <LoadingCard message="Cargando alumnos…" />
      ) : students.length === 0 ? (
        <EmptyState
          icon={<IconUser />}
          title="Sin alumnos"
          description="Agrega el primer alumno de esta escuela con el botón + Alumno."
        />
      ) : visibleStudents.length === 0 ? (
        <div className="emptyHint">Ningún alumno coincide con el filtro.</div>
      ) : (
        <ul className="content-list">
          {visibleStudents.map(student => {
            const m = metricsById.get(student.id);
            return (
              <li key={student.id}>
                <button
                  type="button"
                  className="rosterRow"
                  onClick={() => navigate(`${dojoBase}/students/${student.id}`)}
                >
                  <span className="avatar" aria-hidden="true">
                    {initialsOf(student.name || student.email)}
                  </span>
                  <span className="rosterRowMain">
                    <span className="rosterRowName" style={{ display: 'block' }}>
                      {student.name ?? 'Alumno'}
                    </span>
                    <span className="rosterRowMeta">
                      {student.grade?.name ?? 'Sin grado'}
                      {m ? ` · ${m.attendancePercentage}% asistencia` : ''}
                    </span>
                    {m?.maxStripes ? (
                      <StripeDots count={m.stripes ?? 0} max={m.maxStripes} />
                    ) : null}
                    {studentPills(student)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );

  const contentRow = (c: Content, meta: string) => (
    <li key={c.id}>
      <button
        type="button"
        className="listAction"
        onClick={() => navigate(`${dojoBase}/contents/${c.id}`)}
      >
        <span className="content-listItem">
          <span className="content-listItemMain">
            <span className="content-listItemTitle">{c.title}</span>
            <span className="content-listItemMeta">
              {meta} · {contentAudience(c)}
            </span>
          </span>
          <span className="content-typeBadge">{formatContentType(c.type)}</span>
        </span>
      </button>
    </li>
  );

  const materialSection = (
    <>
      <SectionTitle
        action={
          <button
            className="button small"
            type="button"
            onClick={() => {
              setShowAddContent(true);
              setFormError(null);
            }}
            disabled={loadingDojoData}
          >
            + Material
          </button>
        }
      >
        {contents.length} publicados
      </SectionTitle>
      <p className="muted" style={{ marginTop: -8, fontSize: 13 }}>
        Lo que publicas aquí lo ve solo esta escuela. Por grado lo ve quien ya tiene ese grado o
        uno superior. Lo marcado “Solo profesores” no lo ven los alumnos.
      </p>
      {loadingDojoData ? (
        <LoadingCard message="Cargando contenidos…" />
      ) : (
        <>
          <section className="stack" style={{ gap: 10 }}>
            <h3 className="tileGroupTitle">Para todos los grados</h3>
            {groupedContents.globals.length === 0 ? (
              <div className="emptyHint">Aún no hay material para todos los grados.</div>
            ) : (
              <ul className="content-list">
                {groupedContents.globals.map(c => contentRow(c, 'Todos los grados'))}
              </ul>
            )}
          </section>
          {groupedContents.byGrade.map(group => (
            <section key={group.grade.id} className="stack" style={{ gap: 10 }}>
              <h3 className="tileGroupTitle">
                {group.grade.order}. {group.grade.name}
              </h3>
              <ul className="content-list">{group.items.map(c => contentRow(c, 'Por grado'))}</ul>
            </section>
          ))}
        </>
      )}
    </>
  );

  const eventRow = (event: DojoEvent) => (
    <li key={event.id} className="card" style={{ padding: 14 }}>
      <div className="content-listItem" style={{ alignItems: 'flex-start' }}>
        <span className="content-listItemMain">
          <span className="content-listItemTitle">{event.title}</span>
          <span className="content-listItemMeta">
            {formatEventWhen(event.date, event.time)}
            {event.place ? ` · ${event.place}` : ''}
          </span>
          {event.body ? (
            <span className="muted" style={{ fontSize: 13 }}>
              {event.body}
            </span>
          ) : null}
        </span>
        <span className="event-actions">
          <button className="button ghost small" type="button" onClick={() => openEventForm(event)}>
            Editar
          </button>
          <button
            className="button ghost small"
            type="button"
            onClick={() => void onDeleteEvent(event)}
          >
            Eliminar
          </button>
        </span>
      </div>
    </li>
  );

  const eventsSection = (
    <>
      <SectionTitle
        action={
          <button
            className="button small"
            type="button"
            onClick={() => openEventForm()}
            disabled={loadingDojoData}
          >
            + Evento
          </button>
        }
      >
        Próximos
      </SectionTitle>
      <p className="muted" style={{ marginTop: -8, fontSize: 13 }}>
        Encuentros, seminarios o fechas de examen. Tus alumnos los ven en su app.
      </p>
      {loadingDojoData ? (
        <LoadingCard message="Cargando eventos…" />
      ) : upcomingEvents.length === 0 ? (
        <EmptyState
          icon={<IconFlag />}
          title="Sin eventos próximos"
          description="Publica el próximo encuentro, seminario o fecha de examen."
        />
      ) : (
        <ul className="content-list">{upcomingEvents.map(eventRow)}</ul>
      )}
      {pastEvents.length ? (
        <section className="stack" style={{ gap: 10 }}>
          <h3 className="tileGroupTitle">Realizados</h3>
          <ul className="content-list">{pastEvents.map(eventRow)}</ul>
        </section>
      ) : null}
    </>
  );

  const toolsSection = (
    <>
      <SchoolToolsDirectory dojoId={selectedDojo} canManage={leadsSchool} />
      {leadsSchool ? <details id="configuracion" className="card senseiSetup" open={showSetup} onToggle={event => setShowSetup(event.currentTarget.open)}>
        <summary>Configuración inicial de la escuela</summary>
        {showSetup ? <div className="senseiSetup-body"><SetupChecklist dojoId={selectedDojo} /></div> : null}
      </details> : null}
      <section className="senseiUtilities" aria-label="Ayuda y preferencias de la escuela">
        <Link className="button secondary" to="/sincronizacion">Centro de sincronización</Link>
        <Link className="button secondary" to="/avisos">Avisos de asistencia</Link>
        <Link className="button secondary" to="/ayuda"><IconBook /> Ayuda</Link>
        {canSwitch ? <Link className="button secondary" to="/professor"><IconSwap /> Cambiar escuela</Link> : null}
        <button className="button ghost" type="button" disabled={loadingDojoData} onClick={() => void refreshDojo()}><IconRefresh /> {loadingDojoData ? 'Actualizando…' : 'Actualizar escuela'}</button>
      </section>
    </>
  );

  return (
    <div className="screen">
      <div className="desktopOnly">
        <PageHeader
          title={SECTIONS.find(item => item.key === section)?.label ?? 'Escuela'}
          subtitle={section === 'inicio' ? undefined : selectedDojoName}
          action={
            canSwitch ? (
              <Link className="button secondary" to="/professor">
                Cambiar escuela
              </Link>
            ) : undefined
          }
        />
      </div>


      {showAddStudent || showAddContent || showEventForm ? null : messages}

      {section === 'inicio' ? homeSection : null}
      {section === 'clases' ? classesSection : null}
      {section === 'alumnos' ? studentsSection : null}
      {section === 'finanzas' ? financesSection : null}
      {section === 'material' ? materialSection : null}
      {section === 'eventos' ? eventsSection : null}
      {section === 'herramientas' ? toolsSection : null}

      {showAddStudent ? (
        <Sheet title="Nuevo alumno" onClose={closeStudentForm}>
          <form className="form" onSubmit={e => void onAddStudent(e)}>
            {formError ? (
              <div className="alert error" style={{ marginBottom: 12 }}>
                {formError}
              </div>
            ) : null}
            <p className="muted">
              La participación quedará pendiente hasta aceptar las
              autorizaciones obligatorias. También puedes enviar el formulario
              público de inscripción.
            </p>
            <div className="formGrid">
              <label className="fieldLabel">
                Modalidad de acceso
                <select
                  className="input"
                  value={studentForm.accessMode}
                  onChange={(e) =>
                    setStudentForm({
                      ...studentForm,
                      accessMode: e.target
                        .value as typeof studentForm.accessMode,
                    })
                  }
                >
                  <option value="INDEPENDENT">Propio del alumno adulto</option>
                  <option value="MANAGED">
                    Gestionado por apoderado (sin correo del niño)
                  </option>
                  <option value="SHARED">Compartido con apoderado</option>
                </select>
              </label>
              <label className="fieldLabel">
                Fecha de nacimiento
                <input
                  className="input"
                  type="date"
                  required
                  value={studentForm.birthDate}
                  onChange={(e) =>
                    setStudentForm({
                      ...studentForm,
                      birthDate: e.target.value,
                    })
                  }
                />
              </label>
              {studentForm.accessMode !== "INDEPENDENT" ? (
                <>
                  <label className="fieldLabel">
                    Nombre del apoderado
                    <input
                      className="input"
                      required
                      minLength={2}
                      maxLength={120}
                      value={studentForm.guardianName}
                      onChange={(e) =>
                        setStudentForm({
                          ...studentForm,
                          guardianName: e.target.value,
                        })
                      }
                    />
                  </label>
                  <label className="fieldLabel">
                    Correo del apoderado
                    <input
                      className="input"
                      required
                      type="email"
                      value={studentForm.guardianEmail}
                      onChange={(e) =>
                        setStudentForm({
                          ...studentForm,
                          guardianEmail: e.target.value,
                        })
                      }
                    />
                  </label>
                  <label className="fieldLabel">
                    Relación
                    <input
                      className="input"
                      maxLength={40}
                      value={studentForm.guardianRelation}
                      onChange={(e) =>
                        setStudentForm({
                          ...studentForm,
                          guardianRelation: e.target.value,
                        })
                      }
                    />
                  </label>
                </>
              ) : null}
              <label className="fieldLabel">
                Nombre
                <input
                  className="input"
                  value={studentForm.name}
                  onChange={(e) =>
                    setStudentForm({ ...studentForm, name: e.target.value })
                  }
                  required
                />
              </label>
              {studentForm.accessMode !== "MANAGED" ? (
                <label className="fieldLabel">
                  Correo propio del alumno
                  <input
                    className="input"
                    type="email"
                    value={studentForm.email}
                    onChange={(e) =>
                      setStudentForm({ ...studentForm, email: e.target.value })
                    }
                    required
                  />
                </label>
              ) : null}
              <label className="fieldLabel">
                RUT
                <input
                  className="input"
                  inputMode="text"
                  autoComplete="off"
                  maxLength={12}
                  placeholder="12.345.678-9"
                  value={studentForm.rut}
                  onChange={e => setStudentForm({ ...studentForm, rut: e.target.value })}
                  onBlur={() => {
                    const rut = normalizeRut(studentForm.rut);
                    if (rut) setStudentForm({ ...studentForm, rut: formatRut(rut) });
                  }}
                  required
                />
                <small className="muted">
                  Identifica al alumno: si ya tiene cuenta en otra escuela, se usa la misma.
                </small>
              </label>
              <label className="fieldLabel">
                Contraseña temporal{" "}
                {studentForm.accessMode !== "INDEPENDENT"
                  ? "del apoderado"
                  : "del alumno"}{" "}
                (opcional)
                <input
                  className="input"
                  type="password"
                  minLength={6}
                  autoComplete="new-password"
                  value={studentForm.password}
                  onChange={e => setStudentForm({ ...studentForm, password: e.target.value })}
                  placeholder="Vacía: le enviamos un correo para crearla"
                />
                <small className="muted">
                  Si la defines, deberá cambiarla al entrar por primera vez.
                </small>
              </label>
              <label className="fieldLabel">
                Grado
                <select
                  className="input"
                  value={studentForm.gradeId}
                  onChange={e => setStudentForm({ ...studentForm, gradeId: e.target.value })}
                  required
                >
                  {grades.map(g => (
                    <option key={g.id} value={g.id}>
                      {g.order}. {g.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label
              className="fieldLabel"
              style={{
                display: 'flex',
                gap: 10,
                alignItems: 'flex-start',
                marginTop: 12,
                fontWeight: 500,
              }}
            >
              <input
                type="checkbox"
                checked={studentForm.tutorOk}
                onChange={e => setStudentForm({ ...studentForm, tutorOk: e.target.checked })}
                style={{ marginTop: 3 }}
                required
              />
              <span>
                Confirmo que el alumno es mayor de edad o que su tutor/a autorizó el alta de esta
                cuenta. No registraré datos sensibles innecesarios en notas libres.
              </span>
            </label>
            <button
              className="button block large"
              type="submit"
              disabled={savingStudent}
              style={{ marginTop: 14 }}
            >
              {savingStudent ? 'Guardando…' : 'Agregar alumno'}
            </button>
          </form>
        </Sheet>
      ) : null}

      {showAddContent ? (
        <Sheet title="Nuevo material" onClose={closeContentForm}>
          <form className="form" onSubmit={e => void onAddContent(e)}>
            {formError ? (
              <div className="alert error" style={{ marginBottom: 12 }}>
                {formError}
              </div>
            ) : null}
            <div className="formGrid">
              <label className="fieldLabel">
                Título
                <input
                  className="input"
                  value={contentForm.title}
                  onChange={e => setContentForm({ ...contentForm, title: e.target.value })}
                  required
                />
              </label>
              <label className="fieldLabel">
                Tipo
                <select
                  className="input"
                  value={contentForm.type}
                  onChange={e =>
                    setContentForm({
                      ...contentForm,
                      type: e.target.value as typeof contentForm.type,
                    })
                  }
                >
                  <option value="TEXT">Texto</option>
                  <option value="LINK">Enlace</option>
                  <option value="PDF">PDF</option>
                  <option value="VIDEO">Video</option>
                </select>
              </label>
              <label className="fieldLabel">
                Grado (opcional)
                <select
                  className="input"
                  value={contentForm.gradeId}
                  onChange={e => setContentForm({ ...contentForm, gradeId: e.target.value })}
                >
                  <option value="">Todos los grados</option>
                  {grades.map(g => (
                    <option key={g.id} value={g.id}>
                      {g.order}. {g.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="fieldLabel">
                URL {contentForm.type === 'TEXT' ? '(opcional)' : '(obligatoria)'}
                <input
                  className="input"
                  value={contentForm.url}
                  onChange={e => setContentForm({ ...contentForm, url: e.target.value })}
                />
              </label>
              <label className="fieldLabel" style={{ gridColumn: '1 / -1' }}>
                Texto (opcional)
                <textarea
                  className="input"
                  value={contentForm.body}
                  onChange={e => setContentForm({ ...contentForm, body: e.target.value })}
                  rows={3}
                />
              </label>
            </div>
            <fieldset className="choiceRow">
              <legend className="fieldLabel">¿Quién lo ve?</legend>
              <div className="segmented">
                <button
                  type="button"
                  className={contentForm.staffOnly ? undefined : 'is-active'}
                  aria-pressed={!contentForm.staffOnly}
                  onClick={() => setContentForm({ ...contentForm, staffOnly: false })}
                >
                  Alumnos y profesores
                </button>
                <button
                  type="button"
                  className={contentForm.staffOnly ? 'is-active' : undefined}
                  aria-pressed={contentForm.staffOnly}
                  onClick={() => setContentForm({ ...contentForm, staffOnly: true })}
                >
                  Solo profesores e instructores
                </button>
              </div>
            </fieldset>
            {publishOrg ? (
              <label className="fieldLabel" style={{ marginTop: 12 }}>
                Dónde se publica
                <select
                  className="input"
                  value={contentForm.scope}
                  onChange={e =>
                    setContentForm({
                      ...contentForm,
                      scope: e.target.value as typeof contentForm.scope,
                    })
                  }
                >
                  <option value="DOJO">Solo en {selectedDojoName ?? 'esta escuela'}</option>
                  <option value="ORGANIZATION">
                    En todas las escuelas de {publishOrg.name}
                  </option>
                </select>
                <span className="muted" style={{ fontSize: 13 }}>
                  Eres representante de {publishOrg.name}. El material del estilo completo lo
                  publica Dojirapp.
                </span>
              </label>
            ) : (
              <p className="muted" style={{ marginTop: 12, fontSize: 13 }}>
                Se publica solo en {selectedDojoName ?? 'esta escuela'}.
              </p>
            )}
            <button
              className="button block large"
              type="submit"
              disabled={savingContent}
              style={{ marginTop: 14 }}
            >
              {savingContent ? 'Publicando…' : 'Publicar material'}
            </button>
          </form>
        </Sheet>
      ) : null}

      {showEventForm ? (
        <Sheet title={editingEventId ? 'Editar evento' : 'Nuevo evento'} onClose={closeEventForm}>
          <form className="form" onSubmit={e => void onSaveEvent(e)}>
            {formError ? (
              <div className="alert error" style={{ marginBottom: 12 }}>
                {formError}
              </div>
            ) : null}
            <div className="formGrid">
              <label className="fieldLabel">
                Título
                <input
                  className="input"
                  value={eventForm.title}
                  onChange={e => setEventForm({ ...eventForm, title: e.target.value })}
                  required
                />
              </label>
              <label className="fieldLabel">
                Fecha
                <input
                  className="input"
                  type="date"
                  value={eventForm.date}
                  onChange={e => setEventForm({ ...eventForm, date: e.target.value })}
                  required
                />
              </label>
              <label className="fieldLabel">
                Hora (opcional)
                <input
                  className="input"
                  type="time"
                  value={eventForm.time}
                  onChange={e => setEventForm({ ...eventForm, time: e.target.value })}
                />
              </label>
              <label className="fieldLabel">
                Lugar (opcional)
                <input
                  className="input"
                  value={eventForm.place}
                  onChange={e => setEventForm({ ...eventForm, place: e.target.value })}
                />
              </label>
            </div>
            <label className="fieldLabel" style={{ marginTop: 12, display: 'block' }}>
              Detalle (opcional)
              <textarea
                className="input"
                rows={3}
                value={eventForm.body}
                onChange={e => setEventForm({ ...eventForm, body: e.target.value })}
              />
            </label>
            <button
              className="button block large"
              type="submit"
              disabled={savingEvent}
              style={{ marginTop: 14 }}
            >
              {savingEvent ? 'Guardando…' : editingEventId ? 'Guardar cambios' : 'Publicar evento'}
            </button>
          </form>
        </Sheet>
      ) : null}
    </div>
  );
}
