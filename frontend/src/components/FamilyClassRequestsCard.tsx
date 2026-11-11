import { useSelectionReset } from '../hooks/useSelectionReset';
import { ClassParticipationCard } from './ClassParticipationCard';
import MakeupAvailability from './MakeupAvailability';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { slotsForDate, slotTimeLabel } from '../platform/schedule';
import type { CachedClassSlot } from '../platform/attendanceDraft';
import { CLASS_REQUESTS_CHANGED, enqueueClassRequest, listQueuedClassRequests, loadClassRequestsCache, rememberClassRequest, removeQueuedClassRequest,
  saveClassRequestsCache, updateQueuedClassRequest, type QueuedClassRequest } from '../platform/classRequestsOffline';
import { cancelClassRequest, listClassRequests, type ClassRequest } from '../services/classRequests.service';
import { syncClassRequests } from '../services/classRequestsSync.service';
import { apiErrorMessage } from '../utils/apiError';

const STATUS = { PENDING: 'Por revisar', JUSTIFIED: 'Justificada', REJECTED: 'Rechazada', CANCELLED: 'Cancelada' };
const MAKEUP = { NONE: '', REQUESTED: 'Recuperación solicitada', CONFIRMED: 'Recuperación confirmada', WAITLISTED: 'Recuperación en espera de cupo', CANCELLED: 'Recuperación cancelada' };
const dateLabel = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString('es-CL');
const empty = { date: '', slotId: '', reason: '', makeupDate: '', makeupSlotId: '' };

type Props = { dojoId: string; studentId?: string; slots?: CachedClassSlot[]; standalone?: boolean };
export default function FamilyClassRequestsCard(props: Props) {
  const { user } = useAuth();
  return <><ClassParticipationCard dojoId={props.dojoId} studentId={props.studentId ?? user?.sub ?? ""} /><FamilyClassRequestsForm key={`${user?.sub}:${props.dojoId}:${props.studentId}`} {...props} actorId={user?.sub ?? ''} /></>;
}
function FamilyClassRequestsForm({ dojoId, studentId: selectedStudent, slots = [], standalone = false, actorId }: Props & { actorId: string }) {
  const studentId = selectedStudent ?? actorId;
  const online = useNetworkStatus();
  const [open, setOpen] = useState(standalone);
  const [requests, setRequests] = useState<ClassRequest[]>([]);
  const [queued, setQueued] = useState<QueuedClassRequest[]>([]);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState(empty);
  const [recoveryChoice, setRecoveryChoice] = useState<{ id: string; label: string } | null>(null);
  const [revision, setRevision] = useState(0);
  useSelectionReset([actorId, dojoId, studentId, open, online, revision], () => {
    setError(null);
  });
  useSelectionReset([actorId, dojoId, studentId, open, online, revision], () =>
    setBusy(Boolean(actorId && open && online)),
  );
  useEffect(() => {
    if (!actorId || !open) return;
    let alive = true;
    const cached = async () => {
      const [cache, pending] = await Promise.all([loadClassRequestsCache(actorId, dojoId, studentId), listQueuedClassRequests(actorId)]);
      if (!alive) return;
      setRequests(cache?.items ?? []); setSavedAt(cache?.savedAt ?? null);
      setQueued(pending.filter(item => item.dojoId === dojoId && item.studentId === studentId));
    };
    const reload = () => { void cached().catch(() => { if (alive) setError('No se pudo leer la copia de avisos del dispositivo.'); }); };
    void Promise.resolve().then(reload);
    if (online) {
      void syncClassRequests(actorId).then(() => listClassRequests(dojoId, studentId))
        .then(async rows => { if (alive) await saveClassRequestsCache(actorId, dojoId, studentId, rows); })
        .catch(err => { if (alive) setError(apiErrorMessage(err) ?? 'No se pudo actualizar la lista. Conservamos los pendientes del dispositivo.'); })
        .finally(() => { if (alive) setBusy(false); });
    }
    window.addEventListener(CLASS_REQUESTS_CHANGED, reload);
    window.addEventListener('storage', reload);
    return () => { alive = false; window.removeEventListener(CLASS_REQUESTS_CHANGED, reload); window.removeEventListener('storage', reload); };
  }, [actorId, dojoId, studentId, open, online, revision]);

  const submit = async (event: FormEvent) => {
    event.preventDefault(); if (!actorId) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      await enqueueClassRequest(actorId, dojoId, studentId, { date: form.date, slotId: form.slotId, reason: form.reason,
        ...(form.makeupDate ? { makeupDate: form.makeupDate, makeupSlotId: form.makeupSlotId } : {}) });
      setForm(empty); setMessage('Aviso guardado en este dispositivo. El instructor lo recibirá cuando se confirme el envío.');
      if (online) await syncClassRequests(actorId);
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo guardar el aviso. Inténtalo otra vez antes de cerrar.'); }
    finally { setBusy(false); }
  };
  const cancel = async (request: ClassRequest) => {
    if (!online) return;
    setBusy(true); setError(null);
    try { await rememberClassRequest(actorId, dojoId, studentId, await cancelClassRequest(dojoId, request.id)); setMessage('Aviso cancelado.'); }
    catch (err) { setError(apiErrorMessage(err) ?? 'No se pudo cancelar el aviso. Actualiza la lista para comprobar su estado.'); }
    finally { setBusy(false); }
  };
  const discard = async (item: QueuedClassRequest) => {
    if (item.attemptedAt && !window.confirm('Esto quita solo el pendiente del dispositivo. Si el servidor recibió el aviso, seguirá en la lista y podrás cancelarlo con conexión. ¿Quitar el pendiente local?')) return;
    try { await removeQueuedClassRequest(item); } catch { setError('No se pudo quitar el pendiente del dispositivo.'); }
  };
  const retry = async (item: QueuedClassRequest) => {
    setBusy(true);
    try { await updateQueuedClassRequest(item, { blocked: false, error: undefined }); await syncClassRequests(actorId); }
    catch { setError('No se pudo reintentar el envío. El aviso sigue guardado.'); }
    finally { setBusy(false); }
  };
  const className = (id: string | null) => slots.find(slot => slot.id === id)?.name ?? (id ? 'Clase' : 'Lista del día');
  return <section className="card stack">
    {!standalone ? <button className="button secondary" type="button" aria-expanded={open} onClick={() => setOpen(value => !value)}>Avisar ausencia o solicitar recuperación</button> : <h3>Avisos y recuperaciones</h3>}
    {!online ? <p role="status">Sin conexión: puedes guardar avisos en este dispositivo. Aún no se enviarán al instructor.</p> : null}
    {open ? <>
      <p className="muted">El instructor revisa la justificación y el cupo de recuperación. Este aviso no marca asistencia ni cambia el avance técnico.</p>
      {!standalone ? <Link className="link" to={`/avisos?${new URLSearchParams({ dojo: dojoId, alumno: studentId })}`}>Preparar y abrir mis avisos sin conexión</Link> : null}
      <form onSubmit={event => void submit(event)} className="stack">
        <label>Fecha de ausencia<input className="input" type="date" required value={form.date} onChange={e => setForm(prev => ({ ...prev, date: e.target.value, slotId: '' }))} /></label>
        <label>Clase de ausencia<select className="input" value={form.slotId} onChange={e => setForm(prev => ({ ...prev, slotId: e.target.value }))}>
          <option value="">Lista del día</option>
          {(form.date ? slotsForDate(slots, form.date) : []).map(slot => <option key={slot.id} value={slot.id}>{slot.name} · {slotTimeLabel(slot)}</option>)}
        </select></label>
        <label>Motivo<textarea className="input" required minLength={3} maxLength={500} value={form.reason} onChange={e => setForm(prev => ({ ...prev, reason: e.target.value }))} /></label>
        <label>Fecha para recuperar (opcional)<input className="input" type="date" min={form.date || undefined} value={form.makeupDate} onChange={e => setForm(prev => ({ ...prev, makeupDate: e.target.value, makeupSlotId: '' }))} /></label>
        {form.makeupDate ? <label>Clase de recuperación<select className="input" required value={form.makeupSlotId} onChange={e => setForm(prev => ({ ...prev, makeupSlotId: e.target.value }))}>
          <option value="">Elige una clase</option>{recoveryChoice?.id === form.makeupSlotId && !slotsForDate(slots, form.makeupDate).some(slot => slot.id === recoveryChoice.id) ? <option value={recoveryChoice.id}>{recoveryChoice.label}</option> : null}{slotsForDate(slots, form.makeupDate).map(slot => <option key={slot.id} value={slot.id}>{slot.name} · {slotTimeLabel(slot)}</option>)}
        </select></label> : null}
        <MakeupAvailability dojoId={dojoId} studentId={studentId} date={form.makeupDate} online={online} onSelect={(id, label) => { setRecoveryChoice({ id, label }); setForm(prev => ({ ...prev, makeupSlotId: id })); }} />
        <button className="button" disabled={busy || !actorId}>{online ? 'Enviar aviso al instructor' : 'Guardar aviso sin conexión'}</button>
      </form>
      {queued.length ? <div className="stack"><h4>Pendientes en este dispositivo</h4><ul className="content-list">{queued.map(item => <li key={item.id} className="stack" style={{ padding: 12 }}>
        <strong>{dateLabel(item.input.date)} · {className(item.input.slotId ?? '')}</strong><p>{item.input.reason}</p>
        <span>{item.blocked ? 'Requiere revisión antes de enviar' : 'Envío aún sin confirmar'}</span>
        {item.error ? <p role="status">{item.error}</p> : null}
        {online ? <button className="button secondary" type="button" disabled={busy} onClick={() => void retry(item)}>Reintentar envío</button> : null}
        <button className="button ghost" type="button" disabled={busy} onClick={() => void discard(item)}>Quitar pendiente local</button>
      </li>)}</ul></div> : null}
      <div className="row"><h4>Avisos recibidos por la escuela</h4><button className="button ghost" type="button" disabled={!online || busy} onClick={() => setRevision(value => value + 1)}>Actualizar avisos</button></div>
      {savedAt ? <p className="muted">Copia del {new Date(savedAt).toLocaleString('es-CL')}. Las confirmaciones pueden cambiar al actualizar.</p> : null}
      {busy ? <p role="status">Actualizando avisos…</p> : null}
      <ul className="content-list">{requests.map(request => <li key={request.id} className="stack" style={{ padding: 12 }}>
        <strong>{dateLabel(request.date)} · {request.slotName ?? className(request.slotId)}</strong><span className="pill">{STATUS[request.status]}</span><p>{request.reason}</p>
        {request.makeupDate ? <p>{MAKEUP[request.makeupStatus]} · {dateLabel(request.makeupDate)} · {request.makeupClassName ?? className(request.makeupSlotId)}</p> : null}
        {request.reviewNote ? <p>Instructor: {request.reviewNote}</p> : null}
        {request.status !== 'CANCELLED' ? <button className="button ghost" type="button" disabled={!online || busy} onClick={() => void cancel(request)}>Cancelar aviso</button> : null}
      </li>)}</ul>
      {!busy && !requests.length ? <p className="muted">{savedAt ? 'No hay avisos recibidos en esta copia.' : 'Aún no hay una copia de los avisos recibidos en este dispositivo.'}</p> : null}
      {!online && requests.some(request => request.status !== 'CANCELLED') ? <p className="muted">Conecta el dispositivo para cancelar un aviso que ya recibió la escuela.</p> : null}
    </> : null}
    {error ? <p role="alert" className="alert error">{error}</p> : null}{message ? <p role="status">{message}</p> : null}
  </section>;
}
