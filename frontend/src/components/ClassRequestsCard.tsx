import FamilyClassRequestsCard from './FamilyClassRequestsCard';
import { useEffect, useState, type FormEvent } from 'react';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { slotsForDate, slotTimeLabel } from '../platform/schedule';
import type { CachedClassSlot } from '../platform/attendanceDraft';
import { cancelClassRequest, createClassRequest, listClassRequests, reviewClassRequest, type ClassRequest } from '../services/classRequests.service';
import { apiErrorMessage } from '../utils/apiError';

const STATUS = { PENDING: 'Por revisar', JUSTIFIED: 'Justificada', REJECTED: 'Rechazada', CANCELLED: 'Cancelada' };
const MAKEUP = { NONE: '', REQUESTED: 'Recuperación solicitada', CONFIRMED: 'Recuperación confirmada', WAITLISTED: 'Recuperación en espera de cupo', CANCELLED: 'Recuperación cancelada' };
const dateLabel = (date: string) => new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString('es-CL');

function OnlineClassRequestsCard({ dojoId, studentId, slots = [], staff = false, onChanged, initiallyOpen = false }: {
  dojoId: string; studentId?: string; slots?: CachedClassSlot[]; staff?: boolean; onChanged?: () => void; initiallyOpen?: boolean;
}) {
  const online = useNetworkStatus();
  const [open, setOpen] = useState(initiallyOpen);
  const [requests, setRequests] = useState<ClassRequest[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState({ date: '', slotId: '', reason: '', makeupDate: '', makeupSlotId: '' });
  const [notes, setNotes] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!initiallyOpen || !online) return;
    let active = true;
    listClassRequests(dojoId, studentId, staff)
      .then(rows => { if (active) setRequests(rows); })
      .catch(err => { if (active) setError(apiErrorMessage(err) ?? 'No se pudieron consultar los avisos.'); });
    return () => { active = false; };
  }, [dojoId, studentId, staff, initiallyOpen, online]);
  const run = async (action?: () => Promise<unknown>) => {
    if (!online) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      if (action) await action();
      setRequests(await listClassRequests(dojoId, studentId, staff));
      if (action) { setMessage('Solicitud actualizada.'); onChanged?.(); }
    } catch (err) {
      setError(apiErrorMessage(err) ?? 'No se pudo completar la solicitud. Inténtalo con conexión.');
    } finally { setBusy(false); }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(() => createClassRequest(dojoId, { studentId, date: form.date, slotId: form.slotId,
      reason: form.reason, ...(form.makeupDate ? { makeupDate: form.makeupDate, makeupSlotId: form.makeupSlotId } : {}),
    }));
  };
  const className = (slotId: string | null) => slots.find(slot => slot.id === slotId)?.name ?? (slotId ? 'Clase' : 'Lista del día');
  return (
    <section className="card stack">
      <button className="button secondary" type="button" aria-expanded={open} disabled={!online || busy} onClick={() => {
        setOpen(value => !value); if (!open) void run();
      }}>{staff ? 'Avisos de ausencia y recuperaciones' : 'Avisar ausencia o solicitar recuperación'}</button>
      {!online ? <p className="muted">Los avisos de ausencia se gestionan con conexión.</p> : null}
      {open ? <>
        <p className="muted">El instructor revisa la justificación. Una recuperación requiere confirmación y cupo; este aviso no marca asistencia ni cambia el avance técnico.</p>
        {!staff ? <form onSubmit={submit} className="stack">
          <label>Fecha de ausencia<input className="input" type="date" required value={form.date} onChange={e => setForm(prev => ({ ...prev, date: e.target.value, slotId: '' }))} /></label>
          <label>Clase de ausencia<select className="input" value={form.slotId} onChange={e => setForm(prev => ({ ...prev, slotId: e.target.value }))}>
            <option value="">Lista del día</option>
            {slotsForDate(slots, form.date).map(slot => <option key={slot.id} value={slot.id}>{slot.name} · {slotTimeLabel(slot)}</option>)}
          </select></label>
          <label>Motivo<textarea className="input" required minLength={3} maxLength={500} value={form.reason} onChange={e => setForm(prev => ({ ...prev, reason: e.target.value }))} /></label>
          <label>Fecha para recuperar (opcional)<input className="input" type="date" value={form.makeupDate} min={form.date || undefined} onChange={e => setForm(prev => ({ ...prev, makeupDate: e.target.value, makeupSlotId: '' }))} /></label>
          {form.makeupDate ? <label>Clase de recuperación<select className="input" required value={form.makeupSlotId} onChange={e => setForm(prev => ({ ...prev, makeupSlotId: e.target.value }))}>
            <option value="">Elige una clase</option>
            {slotsForDate(slots, form.makeupDate).map(slot => <option key={slot.id} value={slot.id}>{slot.name} · {slotTimeLabel(slot)}</option>)}
          </select></label> : null}
          <button className="button" type="submit" disabled={busy}>Enviar aviso al instructor</button>
        </form> : <p className="muted">Los cupos consideran alumnos asignados y recuperaciones confirmadas. Las recuperaciones justificadas en espera avanzan automáticamente por orden cuando se libera un lugar.</p>}
        {busy ? <p role="status">Actualizando solicitudes…</p> : null}
        <ul className="content-list">{requests.map(request => <li key={request.id} className="stack" style={{ padding: 12 }}>
          <strong>{staff ? `${request.student.name} · ` : ''}{dateLabel(request.date)} · {className(request.slotId)}</strong>
          <span className="pill">{STATUS[request.status]}</span><p>{request.reason}</p>
          {staff ? <p className="muted">Avisó: {request.createdBy?.name ?? 'Alumno'}</p> : null}
          {request.makeupDate ? <p>{MAKEUP[request.makeupStatus]} · {dateLabel(request.makeupDate)} · {className(request.makeupSlotId)}</p> : null}
          {request.reviewNote ? <p>Instructor: {request.reviewNote}</p> : null}
          {request.status !== 'CANCELLED' ? staff ? <>
            <label>Nota de revisión para {request.student.name}<input className="input" maxLength={280} value={notes[request.id] ?? ''} onChange={e => setNotes(prev => ({ ...prev, [request.id]: e.target.value }))} /></label>
            <div className="actionBar">
              <button className="button secondary" type="button" disabled={busy} onClick={() => void run(() => reviewClassRequest(dojoId, request.id, { status: 'JUSTIFIED', note: notes[request.id] }))}>{request.makeupStatus === 'WAITLISTED' ? 'Revisar cupo' : 'Justificar y revisar recuperación'}</button>
              <button className="button ghost" type="button" disabled={busy} onClick={() => void run(() => reviewClassRequest(dojoId, request.id, { status: 'REJECTED', note: notes[request.id] }))}>Rechazar aviso</button>
            </div>
          </> : <button className="button ghost" type="button" disabled={busy} onClick={() => void run(() => cancelClassRequest(dojoId, request.id))}>Cancelar aviso</button> : null}
        </li>)}</ul>
        {!busy && !requests.length ? <p className="muted">No hay avisos registrados.</p> : null}
      </> : null}
      {error ? <p className="alert error" role="alert">{error}</p> : null}
      {message ? <p role="status">{message}</p> : null}
    </section>
  );
}

export default function ClassRequestsCard(props: { dojoId: string; studentId?: string; slots?: CachedClassSlot[]; staff?: boolean; onChanged?: () => void; initiallyOpen?: boolean }) {
  return props.staff ? <OnlineClassRequestsCard {...props} /> : <FamilyClassRequestsCard {...props} />;
}
