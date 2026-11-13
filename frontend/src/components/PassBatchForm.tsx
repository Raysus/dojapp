import { useState, type FormEvent } from 'react';
import { normalizeToolSearch } from '../platform/schoolTools';
import type { ClassPass } from '../services/schoolDay.service';
import { applyPassBatch, previewPassBatch, type PassBatchInput, type PassBatchPreview } from '../services/schoolManagementTools.service';
import type { DojoStudentListItem } from '../services/students.service';
import { apiErrorMessage } from '../utils/apiError';
import { todayInChile } from '../utils/eventFormat';

export default function PassBatchForm({ dojoId, students, passes, refresh }: {
  dojoId: string; students: DojoStudentListItem[]; passes: ClassPass[]; refresh: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<PassBatchInput['action']>('ISSUE');
  const [ids, setIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [preview, setPreview] = useState<{ data: PassBatchInput; result: PassBatchPreview; requestId: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const list = action === 'ISSUE'
    ? students.map(student => ({ id: student.id, label: student.name ?? 'Alumno' }))
    : passes.filter(pass => !pass.revokedAt && pass.used === 0).map(pass => ({ id: pass.id, label: `${pass.student.name} · ${pass.sessions} clases · vence ${pass.endsOn}` }));
  const filtered = list.filter(row => normalizeToolSearch(row.label).includes(normalizeToolSearch(search)));

  async function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const data: PassBatchInput = action === 'ISSUE'
      ? { action, ids, sessions: Number(fields.get('sessions')), startsOn: String(fields.get('startsOn')), endsOn: String(fields.get('endsOn')) }
      : { action, ids };
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const result = await previewPassBatch(dojoId, data);
      setPreview({ data, result, requestId: crypto.randomUUID() });
    } catch (reason) {
      setError(apiErrorMessage(reason) ?? 'No se pudo preparar la vista previa.');
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!preview?.result.ready) return;
    setBusy(true);
    setError('');
    try {
      const { count } = await applyPassBatch(dojoId, { ...preview.data, preview: preview.result.preview, requestId: preview.requestId });
      setPreview(undefined);
      setIds([]);
      setNotice(`${count} ${count === 1 ? 'pase actualizado' : 'pases actualizados'}.`);
      refresh();
    } catch (reason) {
      setError(apiErrorMessage(reason) ?? 'No se pudo confirmar el lote. Puedes reintentar el mismo envío.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="card stack">
    <h2>Operaciones por lote</h2>
    {notice && <p role="status">{notice}</p>}
    {error && <p className="alert error" role="alert">{error}</p>}
    {!open && <button type="button" className="button secondary" onClick={() => setOpen(true)}>Preparar un lote</button>}
    {open && <form className="stack" onSubmit={prepare} style={preview ? { display: 'none' } : undefined}>
      <fieldset className="formGrid" disabled={busy || Boolean(preview)}>
        <label className="fieldLabel">Operación
          <select className="input" value={action} onChange={event => { setAction(event.target.value as PassBatchInput['action']); setIds([]); setSearch(''); }}>
            <option value="ISSUE">Asignar pases</option><option value="REVOKE">Anular pases sin uso</option>
          </select>
        </label>
        {action === 'ISSUE' && <>
          <label className="fieldLabel">Clases por pase<select className="input" name="sessions"><option value="4">4 clases</option><option value="8">8 clases</option></select></label>
          <label className="fieldLabel">Inicio del lote<input className="input" type="date" name="startsOn" required min={todayInChile()} defaultValue={todayInChile()} /></label>
          <label className="fieldLabel">Vencimiento del lote<input className="input" type="date" name="endsOn" required min={todayInChile()} /></label>
        </>}
        <label className="fieldLabel">Buscar por nombre<input className="input" type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
      </fieldset>
      <fieldset className="stack" disabled={busy || Boolean(preview)}>
        <legend>{ids.length} de 50 seleccionados</legend>
        <div className="stack schoolBatch-options">
          {filtered.map(row => <label key={row.id}>
            <input type="checkbox" checked={ids.includes(row.id)} disabled={ids.length >= 50 && !ids.includes(row.id)}
              onChange={event => setIds(event.target.checked ? [...ids, row.id] : ids.filter(id => id !== row.id))} /> {row.label}
          </label>)}
          {!filtered.length && <p>No hay resultados para esta selección.</p>}
        </div>
      </fieldset>
      <button className="button" disabled={busy || !ids.length}>Ver vista previa</button>
    </form>}
    {preview && <div className="stack">
      <h3>Vista previa del lote</h3>
      {preview.data.action === 'ISSUE' ? <p>Asignar {preview.data.sessions} clases por alumno del {preview.data.startsOn} al {preview.data.endsOn}.</p>
        : <p>Anular los pases indicados.</p>}
      <ul>{preview.result.rows.map(row => <li key={row.id}>{row.name}{row.problem && <strong> · {row.problem}</strong>}</li>)}</ul>
      {!preview.result.ready && <p role="status">Quita los registros marcados antes de confirmar.</p>}
      <div className="actionList">
        <button className="button" type="button" disabled={busy || !preview.result.ready} onClick={() => void confirm()}>Confirmar lote</button>
        <button className="button secondary" type="button" disabled={busy} onClick={() => { setPreview(undefined); setError(''); }}>Volver a la selección</button>
      </div>
    </div>}
  </section>;
}
