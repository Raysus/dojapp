import { useCallback, useRef, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import LoadingCard from '../components/ui/LoadingCard';
import PageHeader from '../components/ui/PageHeader';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { schoolBack } from '../platform/routes';
import { getDojoSchedule } from '../services/schedule.service';
import { createClassIncident, listClassIncidents, reviewClassIncident, type ClassIncident, type IncidentCategory } from '../services/schoolManagementTools.service';
import { apiErrorMessage } from '../utils/apiError';
import { formatEventDay, todayInChile } from '../utils/eventFormat';

const categories: Record<IncidentCategory, string> = { SAFETY: 'Seguridad', CONDUCT: 'Convivencia', FACILITIES: 'Instalaciones', OTHER: 'Otro' };

export default function ClassIncidentsPage() {
  const { dojoId = '' } = useParams();
  return <ClassIncidents key={dojoId} dojoId={dojoId} />;
}

function ClassIncidents({ dojoId }: { dojoId: string }) {
  const [closed, setClosed] = useState(false);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [formOpen, setFormOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState('');
  const retry = useRef<{ payload: string; id: string } | null>(null);
  const load = useCallback(() => listClassIncidents(dojoId, closed, page), [dojoId, closed, page]);
  const records = useAsyncResource(load, !!dojoId, revision);
  const loadSlots = useCallback(() => getDojoSchedule(dojoId), [dojoId]);
  const slots = useAsyncResource(loadSlots, formOpen && !!records.data);
  const reload = () => setRevision(value => value + 1);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const data = { occurredOn: String(fields.get('occurredOn')), category: String(fields.get('category')) as IncidentCategory,
      facts: String(fields.get('facts')).trim(), actionTaken: String(fields.get('actionTaken')).trim(), slotId: String(fields.get('slotId') ?? '') || undefined };
    const payload = JSON.stringify(data);
    if (retry.current?.payload !== payload) retry.current = { payload, id: crypto.randomUUID() };
    setPending(true);
    setError('');
    try {
      await createClassIncident(dojoId, { ...data, requestId: retry.current.id });
      retry.current = null;
      setFormOpen(false);
      setClosed(false);
      setPage(1);
      setNotice('Incidente registrado.');
      reload();
    } catch (reason) {
      setError(apiErrorMessage(reason) ?? 'No se pudo guardar el incidente.');
    } finally {
      setPending(false);
    }
  }

  return <div className="screen stack">
    <PageHeader title="Incidentes de clase" subtitle="Registra lo ocurrido y da seguimiento a las medidas de la escuela."
      back={schoolBack(dojoId)} action={records.data && !formOpen ? <button type="button" className="button" onClick={() => setFormOpen(true)}>Registrar incidente</button> : undefined} />
    {notice && <p role="status">{notice}</p>}
    {(records.error || error) && <div className="alert error" role="alert">
      <p>{error || apiErrorMessage(records.error) || 'No se pudo consultar el registro.'}</p>
      {records.error && <button type="button" className="button secondary" onClick={reload}>Reintentar</button>}
    </div>}
    {formOpen && records.data && <form className="card stack" onSubmit={save}>
      <h2>Nuevo incidente</h2>
      <p>Escribe solo los hechos necesarios. Evita nombres, RUT, diagnósticos y datos de contacto.</p>
      <div className="formGrid">
        <label className="fieldLabel">Fecha del incidente<input name="occurredOn" className="input" type="date" max={todayInChile()} defaultValue={todayInChile()} required /></label>
        <label className="fieldLabel">Categoría<select name="category" className="input">{Object.entries(categories).map(([key, label]) => <option value={key} key={key}>{label}</option>)}</select></label>
        <label className="fieldLabel">Grupo (opcional)<select name="slotId" className="input" disabled={slots.loading || Boolean(slots.error)}>
          <option value="">Sin grupo</option>{slots.data?.map(slot => <option key={slot.id} value={slot.id}>{slot.name} · {slot.startTime}</option>)}
        </select></label>
      </div>
      {slots.error && <p>No se pudo cargar el horario. Puedes guardar sin grupo.</p>}
      <label className="fieldLabel">Qué ocurrió<textarea name="facts" className="input" required minLength={3} maxLength={800} rows={3} /></label>
      <label className="fieldLabel">Medida tomada<textarea name="actionTaken" className="input" required minLength={3} maxLength={600} rows={3} /></label>
      <div className="actionList">
        <button className="button" disabled={pending}>Guardar incidente</button>
        <button type="button" className="button secondary" disabled={pending} onClick={() => { setFormOpen(false); setError(''); }}>Cancelar</button>
      </div>
    </form>}
    <div className="segmented" role="group" aria-label="Estado de los incidentes">
      <button type="button" aria-pressed={!closed} disabled={pending} onClick={() => { setClosed(false); setPage(1); setEditing(''); }}>Abiertos</button>
      <button type="button" aria-pressed={closed} disabled={pending} onClick={() => { setClosed(true); setPage(1); setEditing(''); }}>Cerrados</button>
    </div>
    {records.loading && <LoadingCard message="Cargando incidentes…" />}
    {records.data?.rows.length === 0 && <p>No hay incidentes {closed ? 'cerrados' : 'abiertos'} en esta página.</p>}
    {records.data?.rows.map(row => <article className="card stack" key={row.id}>
      <h2>{categories[row.category]} · {formatEventDay(row.occurredOn)}</h2>
      {row.className && <p>{row.className}</p>}
      <dl className="incident-details">
        <dt>Hechos</dt><dd>{row.facts}</dd>
        <dt>Medida tomada</dt><dd>{row.actionTaken}</dd>
        {row.followUp && <><dt>Último seguimiento</dt><dd>{row.followUp}</dd></>}
        {row.nextReviewOn && <><dt>Próxima revisión</dt><dd>{formatEventDay(row.nextReviewOn)}</dd></>}
      </dl>
      {!row.closedAt && editing !== row.id && <button className="button secondary" type="button" onClick={() => setEditing(row.id)}>Registrar seguimiento</button>}
      {!row.closedAt && editing === row.id && <IncidentReview key={`${row.id}:${row.version}`} dojoId={dojoId} incident={row}
        cancel={() => setEditing('')} saved={finished => { setEditing(''); setNotice(finished ? 'Incidente cerrado.' : 'Seguimiento actualizado.'); reload(); }} />}
    </article>)}
    {(page > 1 || records.data?.more) && <div className="actionList">
      <button type="button" className="button secondary" disabled={page === 1 || records.loading} onClick={() => { setPage(page - 1); setEditing(''); }}>Anterior</button>
      <span>Página {page}</span>
      <button type="button" className="button secondary" disabled={!records.data?.more} onClick={() => { setPage(page + 1); setEditing(''); }}>Siguiente</button>
    </div>}
  </div>;
}

function IncidentReview({ dojoId, incident, saved, cancel }: { dojoId: string; incident: ClassIncident; saved: (closed: boolean) => void; cancel: () => void }) {
  const [close, setClose] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setError('');
    try {
      await reviewClassIncident(dojoId, incident.id, { version: incident.version, close,
        followUp: String(fields.get('followUp')), nextReviewOn: close ? undefined : String(fields.get('nextReviewOn')) });
      saved(close);
    } catch (reason) {
      setError(apiErrorMessage(reason) ?? 'No se pudo guardar el seguimiento.');
    } finally {
      setPending(false);
    }
  }
  return <form className="formGrid" onSubmit={submit}>
    <label className="fieldLabel">Seguimiento o resolución<textarea className="input" name="followUp" required minLength={3} maxLength={600} rows={3} /></label>
    <label><input type="checkbox" checked={close} onChange={event => setClose(event.target.checked)} /> Cerrar este incidente</label>
    {!close && <label className="fieldLabel">Fecha de próxima revisión<input className="input" type="date" name="nextReviewOn" min={todayInChile()} required /></label>}
    {close && <p>El caso cerrado estará disponible durante 180 días.</p>}
    {error && <p className="alert error" role="alert">{error}</p>}
    <div className="actionList">
      <button className="button" disabled={pending}>{close ? 'Confirmar cierre' : 'Guardar seguimiento'}</button>
      <button type="button" className="button secondary" disabled={pending} onClick={cancel}>Cancelar</button>
    </div>
  </form>;
}
