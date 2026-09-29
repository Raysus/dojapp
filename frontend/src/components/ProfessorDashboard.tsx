import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  createDojoContent,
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
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { professorDojoPath } from '../platform/routes';
import { formatEventWhen, isUpcomingEvent, todayInChile } from '../utils/eventFormat';
import PageHeader from './ui/PageHeader';
import EmptyState from './ui/EmptyState';
import LoadingCard from './ui/LoadingCard';
import { IconDojo, IconUser } from './icons';
import StripeDots from './StripeDots';
import type { BillingUsage } from '../services/billing.service';
import { apiErrorMessage } from '../utils/apiError';

type Grade = { id: string; name: string; order: number };
type Content = { id: string; title: string; type: string; gradeId: string | null };
type Dojo = { id: string; name: string; billing?: BillingUsage | null };

const emptyStudentForm = {
  name: '',
  email: '',
  password: '',
  gradeId: '',
  tutorOk: false,
};

const emptyContentForm = {
  title: '',
  type: 'TEXT' as 'PDF' | 'VIDEO' | 'TEXT' | 'LINK',
  url: '',
  body: '',
  gradeId: '',
};

const emptyEventForm = {
  title: '',
  body: '',
  date: '',
  time: '',
  place: '',
};

export default function ProfessorDashboard() {
  const { dojoId: routeDojoId } = useParams<{ dojoId?: string }>();
  const [dojos, setDojos] = useState<Dojo[]>([]);
  const [students, setStudents] = useState<DojoStudentListItem[]>([]);
  const [roster, setRoster] = useState<DojoProgressMetric[]>([]);
  const [noPublishIds, setNoPublishIds] = useState<Set<string>>(new Set());
  const [consentPending, setConsentPending] = useState(0);
  const [grades, setGrades] = useState<Grade[]>([]);
  const [contents, setContents] = useState<Content[]>([]);
  const [events, setEvents] = useState<DojoEvent[]>([]);
  const [loadingDojos, setLoadingDojos] = useState(true);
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
  const navigate = useNavigate();

  const selectedDojo = routeDojoId ?? null;
  const selectedDojoName = dojos.find(d => d.id === selectedDojo)?.name;
  const selectedBilling = dojos.find(d => d.id === selectedDojo)?.billing ?? null;
  const inactiveCount = roster.filter(m => m.inactive).length;

  useEffect(() => {
    getMyDojos()
      .then(setDojos)
      .finally(() => setLoadingDojos(false));
  }, []);

  useEffect(() => {
    if (!selectedDojo) {
      setStudents([]);
      setRoster([]);
      setGrades([]);
      setContents([]);
      setEvents([]);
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
    setConsentPending(0);
    getDojoConsents(selectedDojo)
      .then(overview => {
        if (!mounted) return;
        setNoPublishIds(
          new Set(overview.students.filter(s => !s.canPublishImage).map(s => s.userId)),
        );
        setConsentPending(overview.kpis.pendingStudents);
      })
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

  const openDojo = (dojoId: string) => {
    navigate(professorDojoPath(dojoId));
  };

  const refreshDojo = async () => {
    if (!selectedDojo) return;
    setLoadingDojoData(true);
    try {
      const [studentsRes, gradesRes, contentsRes, eventsRes, rosterRes, dojosRes] = await Promise.all([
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

    setSavingStudent(true);
    setFormError(null);
    setFormSuccess(null);
    try {
      const created = await addStudentToDojo(selectedDojo, {
        name: studentForm.name.trim(),
        email: studentForm.email.trim(),
        password: studentForm.password || undefined,
        gradeId: studentForm.gradeId,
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
        getNetworkErrorMessage(err) ??
          apiErrorMessage(err) ??
          'No se pudo agregar el alumno.',
      );
    } finally {
      setSavingStudent(false);
    }
  };

  const onAddContent = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDojo) return;

    if (
      (contentForm.type === 'LINK' ||
        contentForm.type === 'PDF' ||
        contentForm.type === 'VIDEO') &&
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
      });
      setContentForm(emptyContentForm);
      setShowAddContent(false);
      setFormSuccess('Contenido creado correctamente.');
      await refreshDojo();
    } catch (err) {
      setFormError(
        getNetworkErrorMessage(err) ??
          apiErrorMessage(err) ??
          'No se pudo crear el contenido.',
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

  const closeEventForm = () => {
    setShowEventForm(false);
    setEditingEventId(null);
    setEventForm(emptyEventForm);
  };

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
        getNetworkErrorMessage(err) ??
          apiErrorMessage(err) ??
          'No se pudo guardar el evento.',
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

  return (
    <div className="stack">
      <PageHeader
        title={selectedDojoName ? selectedDojoName : 'Panel del profesor'}
        subtitle={
          selectedDojo
            ? 'Alumnos, asistencia, examen, contenido, eventos y caja de esta escuela.'
            : 'Selecciona una escuela para gestionar alumnos, clases y caja.'
        }
        action={
          selectedDojo ? (
            <button
              className="button secondary"
              type="button"
              onClick={() => navigate('/professor')}
            >
              ← Mis escuelas
            </button>
          ) : undefined
        }
      />

      {formError ? <div className="alert error">{formError}</div> : null}
      {formSuccess ? <div className="alert success">{formSuccess}</div> : null}

      {!selectedDojo ? (
        dojos.length === 0 ? (
          <EmptyState
            icon={<IconDojo />}
            title="No tienes escuelas asignadas"
            description="Pide a un administrador que te asigne a una escuela como profesor o instructor."
          />
        ) : (
          dojos.map(dojo => (
            <div key={dojo.id} className="card dojo-card">
              <div className="dojo-cardHeader">
                <div className="dojo-cardTitle">
                  <span className="dojo-cardIcon" aria-hidden="true">
                    <IconDojo />
                  </span>
                  <h3>{dojo.name}</h3>
                </div>
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => openDojo(dojo.id)}
                >
                  Abrir escuela
                </button>
              </div>
            </div>
          ))
        )
      ) : (
        <>
          <div className="card">
            <div className="dojo-cardHeader">
              <div>
                <h3>Acciones rápidas</h3>
                <p className="muted">Herramientas de la escuela seleccionada</p>
              </div>
              <div className="actionBar">
                <button
                  className="button"
                  type="button"
                  onClick={() => navigate(`/dojos/${selectedDojo}/stats`)}
                  disabled={loadingDojoData}
                >
                  Estadísticas
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => navigate(`/dojos/${selectedDojo}/exams`)}
                  disabled={loadingDojoData}
                >
                  Examen
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => navigate(`/dojos/${selectedDojo}/attendance`)}
                  disabled={loadingDojoData}
                >
                  Asistencia
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => navigate(`/dojos/${selectedDojo}/horario`)}
                  disabled={loadingDojoData}
                >
                  Horario
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => navigate(`/dojos/${selectedDojo}/seguimiento`)}
                  disabled={loadingDojoData}
                >
                  Seguimiento
                  {inactiveCount ? ` (${inactiveCount})` : ''}
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => navigate(`/dojos/${selectedDojo}/grados`)}
                  disabled={loadingDojoData}
                >
                  Grados
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => navigate(`/dojos/${selectedDojo}/torneos`)}
                  disabled={loadingDojoData}
                >
                  Torneos
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => navigate(`/dojos/${selectedDojo}/libreta`)}
                  disabled={loadingDojoData}
                >
                  Libreta
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => navigate(`/dojos/${selectedDojo}/planes-de-clase`)}
                  disabled={loadingDojoData}
                >
                  Planes de clase
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => navigate(`/dojos/${selectedDojo}/finance`)}
                  disabled={loadingDojoData}
                >
                  Contabilidad
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => navigate(`/dojos/${selectedDojo}/consents`)}
                  disabled={loadingDojoData}
                >
                  Autorizaciones
                  {consentPending ? ` (${consentPending} pend.)` : ''}
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => navigate('/marcadores')}
                >
                  Marcadores de torneo
                </button>
                <button
                  className="button ghost"
                  type="button"
                  onClick={() => void refreshDojo()}
                  disabled={loadingDojoData}
                >
                  Actualizar
                </button>
              </div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <div className="dojo-cardHeader">
                <div>
                  <h3>Alumnos</h3>
                  {selectedBilling ? (
                    <p className="muted">
                      Plan {selectedBilling.planName} · {selectedBilling.used}
                      {selectedBilling.cap != null ? ` / ${selectedBilling.cap}` : ''} alumnos activos
                    </p>
                  ) : null}
                </div>
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => {
                    setShowAddStudent(v => !v);
                    setShowAddContent(false);
                    setShowEventForm(false);
                    setFormError(null);
                  }}
                  disabled={loadingDojoData || grades.length === 0 || !!selectedBilling?.atCap}
                >
                  {showAddStudent ? 'Cancelar' : '+ Alumno'}
                </button>
              </div>

              {selectedBilling?.atCap ? (
                <p className="alert error" style={{ marginTop: 12 }}>
                  Cupo completo. Sube de plan o revisa los{' '}
                  <button className="link" type="button" onClick={() => navigate('/planes')}>
                    planes
                  </button>
                  .
                </p>
              ) : null}

              {showAddStudent ? (
                <form className="form" onSubmit={e => void onAddStudent(e)} style={{ marginTop: 12 }}>
                  <div className="formGrid">
                    <label className="fieldLabel">
                      Nombre
                      <input
                        className="input"
                        value={studentForm.name}
                        onChange={e =>
                          setStudentForm({ ...studentForm, name: e.target.value })
                        }
                        required
                      />
                    </label>
                    <label className="fieldLabel">
                      Email
                      <input
                        className="input"
                        type="email"
                        value={studentForm.email}
                        onChange={e =>
                          setStudentForm({ ...studentForm, email: e.target.value })
                        }
                        required
                      />
                    </label>
                    <label className="fieldLabel">
                      Contraseña temporal (opcional)
                      <input
                        className="input"
                        type="password"
                        minLength={6}
                        autoComplete="new-password"
                        value={studentForm.password}
                        onChange={e =>
                          setStudentForm({ ...studentForm, password: e.target.value })
                        }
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
                        onChange={e =>
                          setStudentForm({ ...studentForm, gradeId: e.target.value })
                        }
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
                      onChange={e =>
                        setStudentForm({ ...studentForm, tutorOk: e.target.checked })
                      }
                      style={{ marginTop: 3 }}
                      required
                    />
                    <span>
                      Confirmo que el alumno es mayor de edad o que su tutor/a autorizó
                      el alta de esta cuenta. No registraré datos sensibles innecesarios
                      en notas libres.
                    </span>
                  </label>
                  <button
                    className="button"
                    type="submit"
                    disabled={savingStudent}
                    style={{ marginTop: 12 }}
                  >
                    {savingStudent ? 'Guardando…' : 'Agregar alumno'}
                  </button>
                </form>
              ) : null}

              {loadingDojoData ? (
                <LoadingCard message="Cargando alumnos…" />
              ) : students.length === 0 ? (
                <EmptyState
                  icon={<IconUser />}
                  title="Sin alumnos"
                  description="Agrega el primer alumno de esta escuela con el botón + Alumno."
                />
              ) : (
                <ul className="content-list" style={{ marginTop: 12 }}>
                  {students.map(student => (
                    <li key={student.id}>
                      <button
                        type="button"
                        className="listAction"
                        onClick={() =>
                          navigate(`/dojos/${selectedDojo}/students/${student.id}`)
                        }
                      >
                        <span className="content-listItem">
                          <span className="content-listItemMain">
                            <span className="content-listItemTitle">
                              <span aria-hidden="true">
                                <IconUser />
                              </span>{' '}
                              {student?.name ?? 'Alumno'}
                            </span>
                            <span className="content-listItemMeta">
                              {student?.email ?? 'Sin correo'}
                              {student?.grade?.name
                                ? ` · ${student.grade.name}`
                                : ' · Sin grado'}
                            </span>
                            {(() => {
                              const m = roster.find(r => r.userId === student.id);
                              return m?.maxStripes ? <StripeDots count={m.stripes ?? 0} max={m.maxStripes} /> : null;
                            })()}
                            {(() => {
                              const m = roster.find(r => r.userId === student.id);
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
                                  {m?.inactive ? (
                                    <span className="pill pill-inactive">Inactivo</span>
                                  ) : null}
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
                            })()}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card">
              <div className="dojo-cardHeader">
                <div>
                  <h3>Contenidos</h3>
                  <p className="muted">
                    Pertenecen al arte marcial de esta escuela. Global = lo ve todo el estilo. Por
                    grado = lo ve quien ya tiene ese grado o uno posterior. El alumno no ve títulos
                    de más adelante hasta que lo publiques en un grado que ya tenga, o suba de
                    grado.
                  </p>
                </div>
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => {
                    setShowAddContent(v => !v);
                    setShowAddStudent(false);
                    setShowEventForm(false);
                    setFormError(null);
                  }}
                  disabled={loadingDojoData}
                >
                  {showAddContent ? 'Cancelar' : '+ Contenido'}
                </button>
              </div>

              {showAddContent ? (
                <form className="form" onSubmit={e => void onAddContent(e)} style={{ marginTop: 12 }}>
                  <div className="formGrid">
                    <label className="fieldLabel">
                      Título
                      <input
                        className="input"
                        value={contentForm.title}
                        onChange={e =>
                          setContentForm({ ...contentForm, title: e.target.value })
                        }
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
                        onChange={e =>
                          setContentForm({ ...contentForm, gradeId: e.target.value })
                        }
                      >
                        <option value="">Global (todo el estilo)</option>
                        {grades.map(g => (
                          <option key={g.id} value={g.id}>
                            {g.order}. {g.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="fieldLabel">
                      URL{' '}
                      {contentForm.type === 'TEXT' ? '(opcional)' : '(obligatoria)'}
                      <input
                        className="input"
                        value={contentForm.url}
                        onChange={e =>
                          setContentForm({ ...contentForm, url: e.target.value })
                        }
                      />
                    </label>
                    <label className="fieldLabel" style={{ gridColumn: '1 / -1' }}>
                      Texto (opcional)
                      <textarea
                        className="input"
                        value={contentForm.body}
                        onChange={e =>
                          setContentForm({ ...contentForm, body: e.target.value })
                        }
                        rows={3}
                      />
                    </label>
                  </div>
                  <button
                    className="button"
                    type="submit"
                    disabled={savingContent}
                    style={{ marginTop: 12 }}
                  >
                    {savingContent ? 'Creando…' : 'Crear contenido'}
                  </button>
                </form>
              ) : null}

              {loadingDojoData ? (
                <LoadingCard message="Cargando contenidos…" />
              ) : (
                <>
                  <div style={{ marginTop: 14 }}>
                    <div className="pill" style={{ marginBottom: 10 }}>
                      Globales del estilo
                    </div>
                    {groupedContents.globals.length === 0 ? (
                      <p className="muted">Aún no hay material global para este estilo.</p>
                    ) : (
                      <ul className="content-list">
                        {groupedContents.globals.map(c => (
                          <li key={c.id}>
                            <button
                              type="button"
                              className="listAction"
                              onClick={() =>
                                navigate(`/dojos/${selectedDojo}/contents/${c.id}`)
                              }
                            >
                              <span className="content-listItem">
                                <span className="content-listItemMain">
                                  <span className="content-listItemTitle">{c.title}</span>
                                  <span className="content-listItemMeta">
                                    {c.type} • Global
                                  </span>
                                </span>
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div style={{ marginTop: 18 }}>
                    <div className="pill" style={{ marginBottom: 10 }}>
                      Por grado
                    </div>
                    {groupedContents.byGrade.length === 0 ? (
                      <p className="muted">No hay contenidos por grado.</p>
                    ) : (
                      groupedContents.byGrade.map(group => (
                        <div key={group.grade.id} style={{ marginBottom: 14 }}>
                          <h4 style={{ marginBottom: 8 }}>
                            {group.grade.order}. {group.grade.name}
                          </h4>
                          <ul className="content-list">
                            {group.items.map(c => (
                              <li key={c.id}>
                                <button
                                  type="button"
                                  className="listAction"
                                  onClick={() =>
                                    navigate(`/dojos/${selectedDojo}/contents/${c.id}`)
                                  }
                                >
                                  <span className="content-listItem">
                                    <span className="content-listItemMain">
                                      <span className="content-listItemTitle">{c.title}</span>
                                      <span className="content-listItemMeta">{c.type}</span>
                                    </span>
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="card">
            <div className="dojo-cardHeader">
              <div>
                <h3>Eventos</h3>
                <p className="muted">
                  Encuentros, seminarios o fechas de examen. El alumno ve los próximos de esta escuela.
                </p>
              </div>
              <button
                className="button secondary"
                type="button"
                onClick={() => {
                  if (showEventForm) closeEventForm();
                  else openEventForm();
                }}
                disabled={loadingDojoData}
              >
                {showEventForm ? 'Cancelar' : '+ Evento'}
              </button>
            </div>

            {showEventForm ? (
              <form className="form" onSubmit={e => void onSaveEvent(e)} style={{ marginTop: 12 }}>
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
                  className="button"
                  type="submit"
                  disabled={savingEvent}
                  style={{ marginTop: 12 }}
                >
                  {savingEvent
                    ? 'Guardando…'
                    : editingEventId
                      ? 'Guardar cambios'
                      : 'Publicar evento'}
                </button>
              </form>
            ) : null}

            {loadingDojoData ? (
              <LoadingCard message="Cargando eventos…" />
            ) : events.length === 0 ? (
              <EmptyState
                icon={<IconDojo />}
                title="Sin eventos"
                description="Publica el próximo encuentro, seminario o fecha de examen."
              />
            ) : (
              <ul className="content-list" style={{ marginTop: 12 }}>
                {events.map(event => (
                  <li key={event.id}>
                    <div className="content-listItem">
                      <span className="content-listItemMain">
                        <span className="content-listItemTitle">{event.title}</span>
                        <span className="content-listItemMeta">
                          {formatEventWhen(event.date, event.time)}
                          {event.place ? ` · ${event.place}` : ''}
                          {!isUpcomingEvent(event.date) ? ' · realizado' : ''}
                        </span>
                        {event.body ? <span className="muted">{event.body}</span> : null}
                      </span>
                      <span className="event-actions">
                        <button
                          className="button ghost"
                          type="button"
                          onClick={() => openEventForm(event)}
                        >
                          Editar
                        </button>
                        <button
                          className="button ghost"
                          type="button"
                          onClick={() => void onDeleteEvent(event)}
                        >
                          Eliminar
                        </button>
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
