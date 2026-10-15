import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { loadClosureCache, loadClosureDraft, saveClosureDraft, clearAcceptedClosureDraft, closureCacheKey, type ClosureDraft } from '../platform/classClosureDraft';
import { writeOperation } from '../platform/operationsStorage';
import { getClassClosure, saveClassClosure, type ClassSummary, type ClosureInput, type ClosureView } from '../services/classClosure.service';
import { operationToken } from '../services/operationSession';
import { apiErrorMessage } from '../utils/apiError';

type Props = { dojoId: string; date: string; slotId: string; online: boolean; pendingAttendance: boolean; summary: ClassSummary; planTitle?: string; disabled?: boolean };
export default function ClassClosurePanel(props: Props) {
  const { user } = useAuth();
  return <ClosureForm key={`${user?.sub}:${props.dojoId}:${props.date}:${props.slotId}`} {...props} actorId={user?.sub ?? ''} />;
}
function ClosureForm({ actorId, dojoId, date, slotId, online, pendingAttendance, summary, planTitle, disabled }: Props & { actorId: string }) {
  const [view, setView] = useState<ClosureView>({ current: null, previous: null });
  const [draft, setDraft] = useState<ClosureDraft | null>(null);
  const [savedRequestId, setSavedRequestId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const savingLocal = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        await savingLocal.current.catch(() => undefined);
        const [cached, local] = await Promise.all([loadClosureCache(actorId, dojoId, date, slotId), loadClosureDraft(actorId, dojoId, date, slotId)]);
        if (!alive) return;
        setDraft(local); setSavedRequestId(local?.input.requestId ?? null); setView(cached ?? { current: null, previous: null });
        if (online) {
          const fresh = await getClassClosure(dojoId, date, slotId);
          await writeOperation(closureCacheKey(actorId, dojoId, date, slotId), fresh);
          if (alive) setView(fresh);
        }
      } catch { if (alive) setError('No se pudo actualizar el cierre. Puedes guardar un borrador en este dispositivo.'); }
      finally { if (alive) setReady(true); }
    })();
    return () => { alive = false; };
  }, [actorId, dojoId, date, slotId, online]);
  const current = view.current;
  const input: ClosureInput = draft?.input ?? { date, slotId, worked: current?.worked ?? '', nextClass: current?.nextClass ?? '', notes: current?.notes ?? '', expectedVersion: current?.version ?? null, requestId: '' };
  const persist = (next: ClosureDraft) => {
    setDraft(next); setSavedRequestId(null); setMessage(null);
    const write = savingLocal.current.catch(() => undefined).then(() => saveClosureDraft(next));
    savingLocal.current = write;
    void write.then(() => setSavedRequestId(next.input.requestId)).catch(() => setError('No se pudo guardar el borrador local. Mantén esta pantalla abierta.'));
    return write;
  };
  const change = (field: 'worked' | 'nextClass' | 'notes', value: string) => {
    void persist({ actorId, dojoId, input: { ...input, [field]: value, requestId: crypto.randomUUID() }, updatedAt: new Date().toISOString() });
  };
  const save = async () => {
    if (!actorId || !online || pendingAttendance || busy) return;
    setBusy(true); setError(null); setMessage(null);
    const local: ClosureDraft = draft ?? { actorId, dojoId, input: { ...input, requestId: crypto.randomUUID() }, updatedAt: new Date().toISOString() };
    try {
      await persist(local);
      const token = await operationToken(actorId);
      const received = await saveClassClosure(dojoId, local.input, token);
      const fresh = { ...view, current: received };
      await writeOperation(closureCacheKey(actorId, dojoId, date, slotId), fresh);
      await clearAcceptedClosureDraft(local);
      setView(fresh); setDraft(null); setConflict(false);
      setMessage('Cierre recibido por la escuela. La asistencia conserva su registro independiente.');
    } catch (err) {
      const text = apiErrorMessage(err) ?? 'No se confirmó el cierre. Tu borrador sigue guardado para reintentar.';
      setError(text);
      await persist({ ...local, error: text }).catch(() => undefined);
      if ((err as { response?: { data?: { code?: string } } }).response?.data?.code === 'CLASS_CLOSURE_CONFLICT') {
        setConflict(true);
        try { setView(await getClassClosure(dojoId, date, slotId)); } catch { /* The local draft remains available. */ }
      }
    } finally { setBusy(false); }
  };
  const discard = async () => {
    if (!draft || busy || !window.confirm('¿Descartar este borrador local? El cierre recibido por la escuela se conserva.')) return;
    setBusy(true);
    try {
      await savingLocal.current;
      if (!await clearAcceptedClosureDraft(draft)) {
        setError('El borrador cambió en otra pestaña. Vuelve a abrir esta clase antes de descartarlo.');
        return;
      }
      setDraft(null); setConflict(false); setError(null); setMessage('Borrador local descartado.');
    } catch { setError('No se pudo descartar el borrador. Sigue disponible en este dispositivo.'); }
    finally { setBusy(false); }
  };
  return <section className="card stack" aria-labelledby="class-closure-title">
    <h3 id="class-closure-title">Cierre de clase</h3>
    <p>{summary.present}/{summary.total} presentes · {summary.late} tarde · {summary.absent} ausentes · {summary.justifiedAbsent} ausencias justificadas</p>
    <p>{summary.makeupPresent}/{summary.makeupExpected} recuperaciones utilizadas{planTitle ? ` · Plan: ${planTitle}` : ''}</p>
    {pendingAttendance ? <p role="status">Hay asistencia local pendiente. Sincronízala antes de confirmar el cierre.</p> : null}
    {view.previous?.nextClass ? <div className="alert"><strong>Pendiente de la clase anterior ({view.previous.date.slice(0, 10)})</strong><p style={{ whiteSpace: 'pre-wrap' }}>{view.previous.nextClass}</p></div> : null}
    {current ? <div><strong>Recibido por la escuela · Revisión {current.version}</strong><p className="muted">{new Date(current.closedAt).toLocaleString('es-CL')} · {current.closedBy?.name ?? 'Instructor'} · {current.summary.present}/{current.summary.total} presentes al cierre</p></div> : null}
    <p className="muted">Registra lo trabajado y qué retomar. Las ediciones se guardan como borrador local; confirma el cierre con conexión.</p>
    <label>Contenido trabajado<textarea className="input" rows={3} maxLength={3000} value={input.worked} disabled={!ready || busy || disabled} onChange={e => change('worked', e.target.value)} /></label>
    <label>Para la próxima clase<textarea className="input" rows={2} maxLength={1500} value={input.nextClass} disabled={!ready || busy || disabled} onChange={e => change('nextClass', e.target.value)} /></label>
    <label>Observación de la clase<textarea className="input" rows={2} maxLength={1000} value={input.notes} disabled={!ready || busy || disabled} onChange={e => change('notes', e.target.value)} /></label>
    {draft ? <p role="status">{savedRequestId === draft.input.requestId ? 'Borrador guardado en este dispositivo · Pendiente de confirmar con la escuela.' : 'Guardando borrador en este dispositivo…'}</p> : null}
    {conflict && current ? <div className="alert" role="alert"><strong>Cierre recibido en otro dispositivo</strong><p style={{ whiteSpace: 'pre-wrap' }}>{current.worked}</p><p style={{ whiteSpace: 'pre-wrap' }}>Próxima clase: {current.nextClass}</p><p style={{ whiteSpace: 'pre-wrap' }}>{current.notes}</p><button type="button" className="button secondary" disabled={busy} onClick={() => { void persist({ actorId, dojoId, input: { ...input, expectedVersion: current.version, requestId: crypto.randomUUID() }, updatedAt: new Date().toISOString() }); setConflict(false); setError(null); }}>Revisé el cierre recibido: preparar mi revisión</button></div> : null}
    <button className="button" type="button" disabled={!ready || !online || busy || pendingAttendance || disabled || conflict || !input.worked.trim() || Boolean(current && !draft)} onClick={() => void save()}>{busy ? 'Confirmando cierre…' : !online ? 'Borrador local · Esperando conexión' : current ? 'Confirmar revisión del cierre' : 'Confirmar cierre de clase'}</button>
    {draft ? <button className="button secondary" type="button" disabled={busy || disabled} onClick={() => void discard()}>Descartar borrador local del cierre</button> : null}
    {error ? <p className="alert error" role="alert">{error}</p> : null}{message ? <p role="status">{message}</p> : null}
    <p className="muted">Visible solo para instructores de la escuela. El resumen refleja el momento del cierre; una corrección posterior de asistencia requiere revisar este cierre.</p>
  </section>;
}
