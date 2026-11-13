import { useCallback, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ClassPassDetails } from '../components/ClassPassBalance';
import PassBatchForm from '../components/PassBatchForm';
import LoadingCard from '../components/ui/LoadingCard';
import PageHeader from '../components/ui/PageHeader';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { schoolBack } from '../platform/routes';
import { issueClassPass, listClassPasses, revokeClassPass } from '../services/schoolDay.service';
import { getStudentsByDojo } from '../services/students.service';
import { apiErrorMessage } from '../utils/apiError';
import { todayInChile } from '../utils/eventFormat';

export default function ClassPassesPage() {
  const { dojoId = '' } = useParams();
  return <ClassPasses key={dojoId} dojoId={dojoId} />;
}

function ClassPasses({ dojoId }: { dojoId: string }) {
  const [form, setForm] = useState(() => ({ studentId: '', sessions: 4, startsOn: todayInChile(), endsOn: '' }));
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState('');
  const pending = useRef<{ key: string; id: string } | null>(null);
  const load = useCallback(() => listClassPasses(dojoId, selected || undefined, true), [dojoId, selected]);
  const loadStudents = useCallback(() => getStudentsByDojo(dojoId), [dojoId]);
  const passes = useAsyncResource(load, !!dojoId, revision);
  const students = useAsyncResource(loadStudents, !!passes.data || passes.loading);

  async function change(action: () => Promise<void>, message: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setRevision(value => value + 1);
      setNotice(message);
    } catch (cause) {
      setError(apiErrorMessage(cause) ?? 'No se pudo guardar el pase.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="screen stack">
    <PageHeader title="Pases de clases" subtitle="Asigna pases a tus alumnos y revisa las clases que les quedan."
      back={schoolBack(dojoId)} />
    {passes.loading && <LoadingCard message="Consultando pases…" />}
    {passes.error && <p className="alert error" role="alert">{apiErrorMessage(passes.error) ?? 'No se pudieron consultar los pases.'}</p>}
    {error && <p className="alert error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {students.data && (passes.data || passes.loading) && <PassBatchForm dojoId={dojoId} students={students.data} passes={passes.data ?? []}
      refresh={() => setRevision(value => value + 1)} />}
    {passes.data && <>
      <form className="card stack" onSubmit={event => {
        event.preventDefault();
        const key = JSON.stringify([dojoId, form]);
        if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
        const requestId = pending.current.id;
        void change(async () => {
          await issueClassPass(dojoId, { ...form, requestId });
          pending.current = null;
          setForm(value => ({ ...value, studentId: '' }));
        }, 'Pase asignado.');
      }}>
        <h2>Asignar un pase</h2>
        <p>La familia consulta su saldo en Clases. Cada presencia guardada usa primero el pase vigente que vence antes.</p>
        {students.error && <p role="alert">No se pudo cargar la lista de alumnos.</p>}
        <div className="formGrid">
          <label className="fieldLabel">Alumno
            <select className="input" required value={form.studentId} disabled={busy || students.loading}
              onChange={event => setForm({ ...form, studentId: event.target.value })}>
              <option value="">Selecciona un alumno</option>
              {students.data?.map(student => <option key={student.id} value={student.id}>{student.name ?? student.email ?? 'Alumno'}</option>)}
            </select>
          </label>
          <label className="fieldLabel">Clases
            <select className="input" value={form.sessions} disabled={busy}
              onChange={event => setForm({ ...form, sessions: Number(event.target.value) })}>
              <option value="4">4 clases</option><option value="8">8 clases</option>
            </select>
          </label>
          <label className="fieldLabel">Inicio
            <input type="date" className="input" required min={todayInChile()} value={form.startsOn} disabled={busy}
              onChange={event => setForm({ ...form, startsOn: event.target.value })} />
          </label>
          <label className="fieldLabel">Vencimiento
            <input type="date" className="input" required min={form.startsOn} value={form.endsOn} disabled={busy}
              onChange={event => setForm({ ...form, endsOn: event.target.value })} />
          </label>
        </div>
        <button className="button" type="submit" disabled={busy || !form.studentId}>Asignar pase</button>
      </form>
      <h2>Pases asignados</h2>
      <label className="fieldLabel">Filtrar por alumno
        <select className="input" value={selected} onChange={event => setSelected(event.target.value)}>
          <option value="">Todos los alumnos</option>
          {students.data?.map(student => <option key={student.id} value={student.id}>{student.name ?? 'Alumno'}</option>)}
        </select>
      </label>
      {passes.data.length === 300 && <p>Se muestran los 300 pases con vencimiento más reciente.</p>}
      {!passes.data.length && <p>No hay pases para esta selección.</p>}
      {passes.data.map(pass => <article key={pass.id} className="card stack">
        <h3>{pass.student.name}</h3>
        <ClassPassDetails pass={pass} />
        {!pass.revokedAt && pass.used === 0 && <button className="button secondary" type="button" disabled={busy} onClick={() => {
          if (window.confirm(`¿Anular el pase de ${pass.student.name}?`))
            void change(() => revokeClassPass(dojoId, pass.id), 'Pase anulado.');
        }}>Anular pase</button>}
      </article>)}
    </>}
  </div>;
}
