import { useSelectionReset } from '../hooks/useSelectionReset';
import SchoolCalendar from '../components/SchoolCalendar';
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import EmptyState from '../components/ui/EmptyState';
import LoadingCard from '../components/ui/LoadingCard';
import PageHeader from '../components/ui/PageHeader';
import { IconDojo } from '../components/icons';
import { getNetworkErrorMessage, useNetworkStatus } from '../hooks/useNetworkStatus';
import { saveScheduleCache } from '../platform/attendanceDraft';
import { schoolBack } from '../platform/routes';
import { WEEKDAYS, slotTimeLabel } from '../platform/schedule';
import {
  archiveClassSlot,
  createClassSlot,
  getDojoSchedule,
  updateClassSlot,
  type ClassSlot,
} from '../services/schedule.service';
import { apiErrorMessage } from '../utils/apiError';
import { getStudentsByDojo, type DojoStudentListItem } from '../services/students.service';

const emptyForm = { weekday: 1, name: '', startTime: '19:00', endTime: '20:30', capacity: '' };

const NAME_IDEAS = ['Niños', 'Infantil', 'Juvenil', 'Adultos', 'Principiantes', 'Avanzados', 'Competencia', 'Kata', 'Kumite'];

export default function DojoSchedule() {
  const { dojoId } = useParams();
  return <ScheduleEditor key={dojoId} dojoId={dojoId} />;
}

function ScheduleEditor({ dojoId }: { dojoId?: string }) {
  const online = useNetworkStatus();
  const nameInput = useRef<HTMLInputElement>(null);
  const [slots, setSlots] = useState<ClassSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [students, setStudents] = useState<DojoStudentListItem[]>([]);
  const [rosterSlotId, setRosterSlotId] = useState<string | null>(null);
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const [savingRoster, setSavingRoster] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const busy = saving || savingRoster || archiving;
  const [rosterSearch, setRosterSearch] = useState('');
  const [studentsReady, setStudentsReady] = useState(false);

  useSelectionReset([dojoId], () => {
    setLoading(true);
    setStudentsReady(false);
    setStudents([]);
    setSlots([]);
    setRosterSlotId(null);
  });
  useEffect(() => {
    if (!dojoId) return;

    let alive = true;
    getDojoSchedule(dojoId)
      .then(rows => {
        if (!alive) return;
        setSlots(rows);
        void saveScheduleCache(dojoId, rows);
      })
      .catch(e => alive && setError(getNetworkErrorMessage(e) ?? 'No se pudo cargar el horario.'))
      .finally(() => alive && setLoading(false));
    getStudentsByDojo(dojoId).then(rows => { if (alive) { setStudents(rows); setStudentsReady(true); } }).catch(() => { if (alive) setError('No se pudo cargar a los alumnos. Recarga antes de editar un grupo.'); });
    return () => {
      alive = false;
    };
  }, [dojoId]);

  const byDay = useMemo(
    () =>
      WEEKDAYS.map(day => ({
        ...day,
        slots: slots
          .filter(s => s.weekday === day.value)
          .sort((a, b) => a.startTime.localeCompare(b.startTime)),
      })),
    [slots],
  );

  const replaceSlots = (next: ClassSlot[]) => {
    setSlots(next);
    if (dojoId) void saveScheduleCache(dojoId, next);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dojoId || busy || !online || loading) return;
    if (!form.name.trim()) {
      setError('Escribe un nombre para la clase.');
      nameInput.current?.focus();
      return;
    }
    if (form.endTime && form.endTime <= form.startTime) {
      setError('La hora de término debe ser posterior a la hora de inicio.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    const payload = {
      weekday: Number(form.weekday),
      name: form.name.trim(),
      startTime: form.startTime,
      endTime: form.endTime || null,
      capacity: form.capacity ? Number(form.capacity) : null,
    };
    try {
      if (editingId) {
        const updated = await updateClassSlot(dojoId, editingId, payload);
        replaceSlots(slots.map(s => (s.id === editingId ? updated : s)));
        setNotice(`Clase «${updated.name}» actualizada.`);
      } else {
        const created = await createClassSlot(dojoId, payload);
        replaceSlots([...slots, created]);
        setNotice(`Clase «${created.name}» agregada.`);
      }
      setEditingId(null);
      setForm(current => ({ ...emptyForm, weekday: current.weekday }));
    } catch (err) {
      setError(apiErrorMessage(err) ?? getNetworkErrorMessage(err) ?? 'No se pudo guardar la clase.');
    } finally {
      setSaving(false);
    }
  };

  const onEdit = (slot: ClassSlot) => {
    if (busy || !online) return;
    setError(null);
    setEditingId(slot.id);
    setNotice(null);
    setForm({
      weekday: slot.weekday,
      name: slot.name,
      startTime: slot.startTime,
      endTime: slot.endTime ?? '',
      capacity: slot.capacity?.toString() ?? '',
    });
    // Keep focus inside the tap event so mobile browsers can open their keyboard.
    nameInput.current?.focus();
    nameInput.current?.scrollIntoView?.({ block: 'center' });
  };

  const onRoster = (slot: ClassSlot) => {
    setRosterSearch('');
    setRosterSlotId(current => current === slot.id ? null : slot.id);
    setSelectedStudentIds(new Set(slot.rosterConfigured ? [...slot.studentIds, ...(slot.waitlistStudentIds ?? [])] : students.map(student => student.id)));
    setError(null);
    setNotice(null);
  };

  const saveRoster = async (slot: ClassSlot) => {
    if (!dojoId || !studentsReady || busy || !online) return;
    setSavingRoster(true);
    setError(null);
    try {
      const updated = await updateClassSlot(dojoId, slot.id, { studentIds: [...selectedStudentIds] });
      replaceSlots(slots.map(row => row.id === slot.id ? updated : row));
      setNotice(`Lista de «${slot.name}» guardada: ${updated.studentIds.length} asignados y ${updated.waitlistStudentIds?.length ?? 0} en espera.`);
      setRosterSlotId(null);
    } catch (err) {
      setError(apiErrorMessage(err) ?? getNetworkErrorMessage(err) ?? 'No se pudo guardar la lista de la clase.');
    } finally {
      setSavingRoster(false);
    }
  };

  const onArchive = async (slot: ClassSlot) => {
    if (!dojoId || busy || !online) return;
    const ok = window.confirm(
      `¿Quitar «${slot.name}» del horario? La asistencia ya tomada en esa clase se conserva.`,
    );
    if (!ok) return;
    setArchiving(true);
    setError(null);
    try {
      await archiveClassSlot(dojoId, slot.id);
      replaceSlots(slots.filter(s => s.id !== slot.id));
      if (editingId === slot.id) {
        setEditingId(null);
        setForm(emptyForm);
      }
      setNotice(`«${slot.name}» salió del horario.`);
    } catch (err) {
      setError(apiErrorMessage(err) ?? getNetworkErrorMessage(err) ?? 'No se pudo quitar la clase.');
    } finally {
      setArchiving(false);
    }
  };

  return (
    <div className="stack">
      <PageHeader
        title="Horario"
        subtitle="Organiza las clases habituales y sus alumnos. Al registrar asistencia se selecciona automáticamente la próxima clase. Los porcentajes se calculan según las clases asignadas a cada alumno."
        back={schoolBack(dojoId)}
      />

      {!online ? <p className="alert" role="status">Necesitas conexión para actualizar el horario y los grupos.</p> : null}
      {error ? (
        <div className="alert error" role="alert">
          {error}
        </div>
      ) : null}
      {notice ? <div className="alert success">{notice}</div> : null}

      <SchoolCalendar key={dojoId} dojoId={dojoId ?? ''} manage slots={slots} />
      {!loading && studentsReady && students.some(student => !slots.some(slot => !slot.rosterConfigured || slot.studentIds.includes(student.id) || slot.waitlistStudentIds?.includes(student.id))) && <div className="card stack"><h3>Alumnos sin grupo asignado</h3><p>Estos alumnos no tienen una clase asignada ni están en espera. Abre «Alumnos» en una clase para agregarlos.</p><p>{students.filter(student => !slots.some(slot => !slot.rosterConfigured || slot.studentIds.includes(student.id) || slot.waitlistStudentIds?.includes(student.id))).map(s => s.name).join(', ')}</p></div>}
      {!loading && slots.some(s => !s.rosterConfigured) && <p className="alert">Hay clases abiertas a toda la escuela. Configura sus alumnos para que las familias vean solo los grupos correspondientes. El nombre «Infantil» o «Adultos» no asigna alumnos automáticamente.</p>}
      <div className="card">
        <h3>{editingId ? 'Editar clase' : 'Agregar clase'}</h3>
        <form className="form" onSubmit={e => void onSubmit(e)} style={{ marginTop: 12 }}>
          <fieldset disabled={busy || !online || loading} aria-label="Datos de la clase" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <div className="formGrid">
            <label className="fieldLabel">
              Día
              <select
                className="input"
                value={form.weekday}
                onChange={e => setForm(prev => ({ ...prev, weekday: Number(e.target.value) }))}
              >
                {WEEKDAYS.map(day => (
                  <option key={day.value} value={day.value}>
                    {day.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="fieldLabel">
              Nombre
              <input
                className="input"
                type="text"
                ref={nameInput}
                value={form.name}
                onChange={e => setForm(prev => ({ ...prev, name: e.target.value }))}
                required
                maxLength={80}
                list="class-name-ideas"
                placeholder="Ej. Niños, Adultos, Competencia"
              />
              <datalist id="class-name-ideas">
                {NAME_IDEAS.map(name => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </label>
            <label className="fieldLabel">Cupo máximo (vacío: sin límite)
              <input className="input" type="number" min={1} max={1000} value={form.capacity}
                onChange={e => setForm(prev => ({ ...prev, capacity: e.target.value }))} />
            </label>
            <label className="fieldLabel">
              Inicio
              <input
                className="input"
                type="time"
                value={form.startTime}
                onChange={e => setForm(prev => ({ ...prev, startTime: e.target.value }))}
                required
              />
            </label>
            <label className="fieldLabel">
              Término
              <input
                className="input"
                type="time"
                value={form.endTime}
                onChange={e => setForm(prev => ({ ...prev, endTime: e.target.value }))}
              />
            </label>
          </div>
          </fieldset>
          <div className="actionBar" style={{ marginTop: 14 }}>
            <button className="button" type="submit" disabled={busy || !online || loading}>
              {saving ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Agregar al horario'}
            </button>
            {editingId ? (
              <button
                className="button ghost"
                type="button"
                disabled={busy}
                onClick={() => {
                  setEditingId(null);
                  setForm(emptyForm);
                }}
              >
                Cancelar
              </button>
            ) : null}
          </div>
        </form>
      </div>

      {loading ? (
        <LoadingCard message="Cargando horario…" />
      ) : !slots.length ? (
        <EmptyState
          icon={<IconDojo />}
          title="Aún no hay clases en el horario"
          description="Agrega las clases fijas de la semana. Mientras tanto, la asistencia sigue funcionando como lista del día."
        />
      ) : (
        <div className="scheduleWeek">
          {byDay
            .filter(day => day.slots.length)
            .map(day => (
              <section key={day.value} className="card scheduleDay">
                <h3>{day.label}</h3>
                <ul className="scheduleSlots">
                  {day.slots.map(slot => (
                    <Fragment key={slot.id}>
                    <li className={editingId === slot.id ? 'is-editing' : undefined}>
                      <div>
                        <strong>{slot.name}</strong>
                        <span className="muted">{slotTimeLabel(slot)}</span>
                        <small className="muted">{slot.rosterConfigured ? `${slot.studentIds.length}${slot.capacity ? `/${slot.capacity}` : ''} alumnos asignados` : 'Toda la escuela'} · {slot.waitlistStudentIds?.length ?? 0} en espera</small>
                      </div>
                      <div className="scheduleSlotActions">
                        <button className="button ghost small" type="button" disabled={!studentsReady || busy || !online} onClick={() => onRoster(slot)}>
                          {rosterSlotId === slot.id ? 'Cerrar lista' : 'Alumnos'}
                        </button>
                        <Link
                          className="button ghost small"
                          to={`/dojos/${dojoId}/attendance?slot=${slot.id}`}
                        >
                          Lista
                        </Link>
                        <button className="button ghost small" type="button" disabled={busy || !online} onClick={() => onEdit(slot)}>
                          Editar
                        </button>
                        <button
                          className="button ghost small"
                          type="button"
                          disabled={busy || !online}
                          onClick={() => void onArchive(slot)}
                          aria-label={`Quitar ${slot.name} del horario`}
                        >
                          Quitar
                        </button>
                      </div>
                    </li>
                    {rosterSlotId === slot.id ? (
                      <li key={`${slot.id}-roster`} className="scheduleRoster">
                        <div>
                          <strong>Alumnos de {slot.name}</strong>
                          <p className="muted">Los alumnos asignados conservan su lugar. Si se supera el cupo, los restantes quedan en espera y avanzan en orden cuando se libera un lugar.</p>
                        </div>
                        <label className="fieldLabel">Buscar alumno o grado<input className="input" value={rosterSearch} onChange={e => setRosterSearch(e.target.value)} /></label>
                        <label className="fieldLabel">Copiar selección de otro grupo<select className="input" disabled={busy || !online} value="" onChange={e => { const source = slots.find(s => s.id === e.target.value); if (source) setSelectedStudentIds(new Set(source.rosterConfigured ? [...source.studentIds, ...(source.waitlistStudentIds ?? [])] : students.map(s => s.id))); }}><option value="">Elige una clase para copiar</option>{slots.filter(s => s.id !== slot.id).map(s => <option key={s.id} value={s.id}>{s.name} · {WEEKDAYS.find(d => d.value === s.weekday)?.label} · {s.startTime}</option>)}</select></label>
                        <p className="muted">Copiar reemplaza solo esta selección. Revisa los alumnos y guarda para aplicar. {selectedStudentIds.size} seleccionados{slot.capacity ? ` · Cupo: ${slot.capacity}` : ''}.</p>
                        <ul className="pickList">
                          {students.filter(student => `${student.name ?? ''} ${student.grade?.name ?? ''}`.toLocaleLowerCase('es').includes(rosterSearch.trim().toLocaleLowerCase('es'))).map(student => (
                            <li key={student.id}>
                              <label>
                                <input
                                  type="checkbox"
                                  disabled={busy || !online}
                                  checked={selectedStudentIds.has(student.id)}
                                  onChange={() => setSelectedStudentIds(current => {
                                    const next = new Set(current);
                                    if (next.has(student.id)) next.delete(student.id); else next.add(student.id);
                                    return next;
                                  })}
                                />
                                <span>{student.name ?? 'Alumno sin nombre'}</span>
                                {slot.waitlistStudentIds?.includes(student.id) ? <span className="pill">En espera</span> : null}
                                {student.grade ? <span className="muted"> · {student.grade.name}</span> : null}
                              </label>
                            </li>
                          ))}
                        </ul>
                        <div className="actionBar">
                          <button className="button small" type="button" disabled={busy || !online} onClick={() => void saveRoster(slot)}>
                            {savingRoster ? 'Guardando…' : 'Guardar lista de clase'}
                          </button>
                          <button className="button ghost small" type="button" disabled={busy} onClick={() => onRoster(slot)}>Cancelar</button>
                        </div>
                      </li>
                    ) : null}
                    </Fragment>
                  ))}
                </ul>
              </section>
            ))}
        </div>
      )}
    </div>
  );
}
