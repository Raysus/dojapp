import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import EmptyState from '../components/ui/EmptyState';
import LoadingCard from '../components/ui/LoadingCard';
import PageHeader from '../components/ui/PageHeader';
import { IconDojo } from '../components/icons';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { professorDojoPath } from '../platform/routes';
import { BUDO_KIND_LABEL } from '../platform/tournament';
import { addBudoRecord, listBudoGroups, removeBudoRecord, type BudoGroup, type BudoKind } from '../services/budo.service';
import { getStudentsByDojo, type DojoStudentListItem } from '../services/students.service';
import { apiErrorMessage } from '../utils/apiError';

const emptyForm = { kind: 'SEMINAR' as BudoKind, title: '', date: '', instructor: '', place: '', hours: '' };

export default function DojoBudo() {
  const { dojoId = '' } = useParams();
  const [groups, setGroups] = useState<BudoGroup[]>([]);
  const [students, setStudents] = useState<DojoStudentListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');

  const reload = () => listBudoGroups(dojoId).then(setGroups);

  useEffect(() => {
    let alive = true;
    Promise.all([listBudoGroups(dojoId), getStudentsByDojo(dojoId)])
      .then(([g, s]) => {
        if (!alive) return;
        setGroups(g);
        setStudents(s);
      })
      .catch(e => alive && setError(getNetworkErrorMessage(e) ?? 'No se pudo cargar la libreta.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [dojoId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return students.filter(s => !q || (s.name ?? '').toLowerCase().includes(q));
  }, [students, query]);

  const toggle = (id: string) =>
    setPicked(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!picked.size) {
      setError('Marca a los alumnos que asistieron.');
      return;
    }
    const hours = Number(form.hours.replace(',', '.'));
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await addBudoRecord(dojoId, {
        userIds: [...picked],
        kind: form.kind,
        title: form.title.trim(),
        date: form.date,
        instructor: form.instructor.trim() || undefined,
        place: form.place.trim() || undefined,
        hours: form.hours.trim() && Number.isFinite(hours) ? hours : undefined,
      });
      setNotice(`Quedó anotado en la libreta de ${res.added} ${res.added === 1 ? 'alumno' : 'alumnos'}.`);
      setForm(emptyForm);
      setPicked(new Set());
      await reload();
    } catch (err) {
      setError(apiErrorMessage(err) ?? getNetworkErrorMessage(err) ?? 'No se pudo guardar.');
    } finally {
      setSaving(false);
    }
  };

  const onRemove = async (recordId: string, name: string, title: string) => {
    if (!window.confirm(`¿Quitar «${title}» de la libreta de ${name}?`)) return;
    try {
      await removeBudoRecord(dojoId, recordId);
      await reload();
    } catch (err) {
      setError(apiErrorMessage(err) ?? 'No se pudo quitar.');
    }
  };

  return (
    <div className="stack">
      <PageHeader
        title="Libreta de budo"
        subtitle="Seminarios, cursos y gasshuku fuera de las clases. Queda en la libreta de cada alumno y lo acompaña si cambia de escuela."
        action={
          <Link className="link" to={dojoId ? professorDojoPath(dojoId) : '/professor'}>
            ← Volver
          </Link>
        }
      />

      {error ? (
        <div className="alert error" role="alert">
          {error}
        </div>
      ) : null}
      {notice ? <div className="alert success">{notice}</div> : null}

      <form className="card" onSubmit={e => void onSubmit(e)}>
        <h3>Anotar actividad</h3>
        <div className="formGrid" style={{ marginTop: 12 }}>
          <label className="fieldLabel">
            Tipo
            <select className="input" value={form.kind} onChange={e => setForm({ ...form, kind: e.target.value as BudoKind })}>
              {(Object.keys(BUDO_KIND_LABEL) as BudoKind[]).map(k => (
                <option key={k} value={k}>
                  {BUDO_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="fieldLabel">
            Nombre
            <input
              className="input"
              required
              minLength={2}
              maxLength={120}
              placeholder="Seminario de kata"
              value={form.title}
              onChange={e => setForm({ ...form, title: e.target.value })}
            />
          </label>
          <label className="fieldLabel">
            Fecha
            <input className="input" type="date" required value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} />
          </label>
          <label className="fieldLabel">
            Dictado por
            <input
              className="input"
              maxLength={120}
              placeholder="Sensei invitado"
              value={form.instructor}
              onChange={e => setForm({ ...form, instructor: e.target.value })}
            />
          </label>
          <label className="fieldLabel">
            Lugar
            <input className="input" maxLength={160} value={form.place} onChange={e => setForm({ ...form, place: e.target.value })} />
          </label>
          <label className="fieldLabel">
            Horas
            <input
              className="input"
              inputMode="decimal"
              placeholder="—"
              value={form.hours}
              onChange={e => setForm({ ...form, hours: e.target.value })}
            />
          </label>
        </div>
        <h4 style={{ marginTop: 14 }}>Asistieron {picked.size ? `(${picked.size})` : ''}</h4>
        <input
          className="input"
          type="search"
          placeholder="Buscar alumno"
          aria-label="Buscar alumno"
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
        <ul className="pickList">
          {filtered.map(s => (
            <li key={s.id}>
              <label>
                <input type="checkbox" checked={picked.has(s.id)} onChange={() => toggle(s.id)} />
                <span>{s.name}</span>
              </label>
            </li>
          ))}
        </ul>
        <div className="actionBar">
          <button className="button" type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Anotar en la libreta'}
          </button>
        </div>
      </form>

      {loading ? (
        <LoadingCard message="Cargando libreta…" />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={<IconDojo />}
          title="Nada anotado todavía"
          description="Cuando tus alumnos vayan a un seminario o curso, anótalo arriba para todos de una vez."
        />
      ) : (
        <div className="card">
          <h3>Actividades anotadas</h3>
          <ul className="budoList">
            {groups.map(g => (
              <li key={g.key}>
                <strong>{g.title}</strong>
                <span className="muted">
                  {[
                    BUDO_KIND_LABEL[g.kind],
                    new Date(`${g.date}T12:00:00`).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }),
                    g.instructor,
                    g.hours ? `${g.hours} h` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                <div className="student-pills" style={{ marginTop: 8 }}>
                  {g.people.map(p => (
                    <button
                      key={p.recordId}
                      type="button"
                      className="pill"
                      title="Quitar de su libreta"
                      onClick={() => void onRemove(p.recordId, p.name, g.title)}
                    >
                      {p.name} ×
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
