import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listExamDrafts, type ExamDraft } from '../platform/examOffline';
import { useAuth } from '../auth/AuthContext';
import PageHeader from '../components/ui/PageHeader';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { ATTENDANCE_DRAFTS_CHANGED, listPendingAttendanceDrafts, type AttendanceDraft } from '../platform/attendanceDraft';
import { CLASS_REQUESTS_CHANGED, listQueuedClassRequests, updateQueuedClassRequest, loadClassRequestTargets, loadClassRequestsCache, type QueuedClassRequest } from '../platform/classRequestsOffline';
import { listClosureDrafts, type ClosureDraft } from '../platform/classClosureDraft';
import { OPERATIONS_CHANGED, operationKeys, readOperation, type OperationSchool, type AttendanceSyncState } from '../platform/operationsStorage';
import { cachedOperationSchools, refreshOperationSchools } from '../services/operationSchools.service';
import { syncAttendanceDrafts } from '../services/attendanceSync.service';
import { syncClassRequests } from '../services/classRequestsSync.service';

type Prepared = { dojoId: string; date: string; savedAt: string; sessions: Array<{ slotId: string; total: number; makeups: number; planTitle: string | null }> };
const attendanceUrl = (dojoId: string, date: string, slotId = '') => `/dojos/${encodeURIComponent(dojoId)}/attendance?${new URLSearchParams({ date, slot: slotId })}`;

export default function SyncCenterPage() {
  const { user } = useAuth();
  return <SyncCenter key={user?.sub} actorId={user?.sub ?? ''} staff={user?.role === 'PROFESSOR'} />;
}
function SyncCenter({ actorId, staff }: { actorId: string; staff: boolean }) {
  const online = useNetworkStatus();
  const [schools, setSchools] = useState<OperationSchool[]>([]);
  const [attendance, setAttendance] = useState<AttendanceDraft[]>([]);
  const [notices, setNotices] = useState<QueuedClassRequest[]>([]);
  const [exams, setExams] = useState<ExamDraft[]>([]);
  const [closures, setClosures] = useState<ClosureDraft[]>([]);
  const [states, setStates] = useState<AttendanceSyncState[]>([]);
  const [prepared, setPrepared] = useState<Prepared[]>([]);
  const [receivedNotices, setReceivedNotices] = useState<Array<{ id: string; name: string; date: string; status: string }>>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const refresh = useCallback(async (allowed: OperationSchool[]) => {
    const ids = new Set(allowed.map(school => school.id));
    const [drafts, queue, endings, targets, statusKeys, dayKeys] = await Promise.all([
      staff ? Promise.all(allowed.map(school => listPendingAttendanceDrafts(school.id))) : [], listQueuedClassRequests(actorId),
      staff ? listClosureDrafts(actorId) : [], loadClassRequestTargets(actorId),
      staff ? operationKeys(`attendance_sync:${actorId}:`) : [], staff ? operationKeys(`prepared_operation_day:${actorId}:`) : [],
    ]);
    const [statusRows, dayRows] = await Promise.all([
      Promise.all(statusKeys.map(key => readOperation<AttendanceSyncState>(key))),
      Promise.all(dayKeys.map(key => readOperation<Prepared>(key))),
    ]);
    setExams(staff ? (await listExamDrafts(actorId)).filter(row => ids.has(row.dojoId)) : []);
    setAttendance(drafts.flat()); setNotices(queue); setClosures(endings.filter(row => ids.has(row.dojoId)));
    setStates(statusRows.filter((row): row is AttendanceSyncState => !!row && ids.has(row.dojoId)).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30));
    setPrepared(dayRows.filter((row): row is Prepared => !!row && ids.has(row.dojoId)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 14));
    const received = await Promise.all((targets?.items ?? []).map(async target => {
      const cache = await loadClassRequestsCache(actorId, target.dojoId, target.studentId);
      return (cache?.items ?? []).map(item => ({ id: item.id, name: `${target.name} · ${target.dojoName}`, date: item.date.slice(0, 10), status: item.status === 'CANCELLED' ? 'Cancelado' : item.makeupStatus === 'CONFIRMED' ? 'Recuperación confirmada' : item.makeupStatus === 'WAITLISTED' ? 'Recuperación en espera' : 'Recibido por la escuela' }));
    }));
    setReceivedNotices(received.flat().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20));
    setNames(Object.fromEntries((targets?.items ?? []).map(item => [`${item.dojoId}:${item.studentId}`, `${item.name} · ${item.dojoName}`])));
  }, [actorId, staff]);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        let allowed = staff ? await cachedOperationSchools(actorId) ?? [] : [];
        if (staff && online) {
          try { allowed = await refreshOperationSchools(actorId); }
          catch { if (alive) setError('No se pudieron actualizar tus escuelas. Se muestra la copia de esta cuenta; los permisos se comprobarán al enviar.'); }
        }
        if (alive) { setSchools(allowed); await refresh(allowed); }
      } catch { if (alive) setError('No se pudo leer la información local. No cierres tus listas hasta comprobar sus borradores.'); }
      finally { if (alive) setReady(true); }
    })();
    return () => { alive = false; };
  }, [actorId, staff, online, refresh]);
  useEffect(() => {
    let alive = true;
    const update = () => { if (alive) void refresh(schools).catch(() => setError('No se pudo actualizar la cola local.')); };
    for (const event of [OPERATIONS_CHANGED, ATTENDANCE_DRAFTS_CHANGED, CLASS_REQUESTS_CHANGED, 'storage', 'focus']) window.addEventListener(event, update);
    return () => { alive = false; for (const event of [OPERATIONS_CHANGED, ATTENDANCE_DRAFTS_CHANGED, CLASS_REQUESTS_CHANGED, 'storage', 'focus']) window.removeEventListener(event, update); };
  }, [schools, refresh]);
  const synchronize = async () => {
    if (!online || busy) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      let review = false;
      for (const school of schools) {
        const result = await syncAttendanceDrafts(actorId, school.id);
        if (result.error) setError(result.error);
        if (result.conflict) review = true;
      }
      await syncClassRequests(actorId);
      await refresh(schools);
      setMessage(review ? 'Hay conflictos de asistencia. Abre la lista indicada para revisar ambas versiones.' : 'Revisión de envíos terminada. Los cierres se confirman desde su clase.');
    } catch { setError('No se completó la sincronización. Los registros pendientes siguen guardados.'); }
    finally { setBusy(false); }
  };
  const schoolName = (id: string) => schools.find(school => school.id === id)?.name ?? 'Escuela';
  return <div className="stack">
    <PageHeader title="Centro de sincronización" subtitle="Consulta los registros guardados en este dispositivo y los recibidos por tu escuela." />
    <section className="card stack"><h3>{online ? 'Con conexión' : 'Sin conexión'}</h3><p>Asistencias: {attendance.length} listas pendientes · Avisos: {notices.length} pendientes · Cierres: {closures.length} borradores · Exámenes: {exams.length} borradores</p>
      <p className="muted">Los borradores locales aún no confirman recepción. Se conservan hasta recibir respuesta del servidor. Los cierres y las evaluaciones requieren tu confirmación desde su pantalla.</p>
      <button className="button" type="button" disabled={!online || busy || !ready} onClick={() => void synchronize()}>{busy ? 'Sincronizando…' : 'Sincronizar asistencias y avisos'}</button>
      {!ready ? <p role="status">Leyendo registros…</p> : null}{error ? <p className="alert error" role="alert">{error}</p> : null}{message ? <p role="status">{message}</p> : null}
    </section>
    {staff ? <section className="card stack"><h3>Asistencias guardadas en este dispositivo</h3>{!attendance.length ? <p>No hay listas pendientes.</p> : <ul className="content-list">{attendance.map(draft => {
      const state = states.find(row => row.dojoId === draft.dojoId && row.date === draft.date && row.slotId === (draft.slotId ?? ''));
      return <li key={`${draft.dojoId}:${draft.date}:${draft.slotId}`}><strong>{schoolName(draft.dojoId)} · {draft.date} · {draft.slotId ? 'Lista de clase' : 'Lista del día'}</strong><p>{draft.items.length} alumnos · {state?.state === 'conflict' ? 'Conflicto: necesita revisión' : state?.state === 'error' ? 'Envío con error' : 'Pendiente de recepción'}</p>{state?.message ? <p className="muted">{state.message}</p> : null}<Link className="link" to={attendanceUrl(draft.dojoId, draft.date, draft.slotId)}>Abrir lista y revisar</Link></li>;
    })}</ul>}</section> : null}
    <section className="card stack"><h3>Avisos guardados en este dispositivo</h3>{!notices.length ? <p>No hay avisos pendientes.</p> : <ul className="content-list">{notices.map(item => <li key={item.id}><strong>{names[`${item.dojoId}:${item.studentId}`] ?? 'Aviso de tu cuenta'} · {item.input.date}</strong><p>{item.blocked ? 'Necesita revisión' : 'Pendiente de recepción'}{item.error ? ` · ${item.error}` : ''}</p>{item.blocked ? <button className="button secondary" type="button" disabled={busy || !online} onClick={() => { void updateQueuedClassRequest(item, { blocked: false, error: undefined }).then(() => syncClassRequests(actorId)).catch(() => setError('No se pudo reintentar el aviso.')); }}>Reintentar aviso</button> : null}</li>)}</ul>}<Link className="link" to="/avisos">Abrir avisos y recuperaciones</Link></section>
    {receivedNotices.length ? <section className="card stack"><h3>Avisos recibidos por la escuela</h3><p className="muted">Última copia guardada. Abre Avisos y recuperaciones con conexión para actualizar su estado.</p><ul className="content-list">{receivedNotices.map(row => <li key={row.id}>{row.name} · {row.date} · {row.status}</li>)}</ul></section> : null}
    {staff ? <section className="card stack"><h3>Evaluaciones de examen por confirmar</h3><p className="muted">Se conservan en este dispositivo. El resultado y el cambio de grado requieren revisión y confirmación desde Examen.</p>{exams.length ? <ul className="content-list">{exams.map(item => <li key={item.row.id}><strong>{schoolName(item.dojoId)} · {item.row.name}</strong><p>Borrador local · {new Date(item.savedAt).toLocaleString('es-CL')}</p><Link className="link" to={`/dojos/${encodeURIComponent(item.dojoId)}/exams`}>Revisar evaluación</Link></li>)}</ul> : <p>No hay evaluaciones pendientes.</p>}</section> : null}
    {staff ? <section className="card stack"><h3>Cierres por confirmar</h3>{!closures.length ? <p>No hay borradores de cierre.</p> : <ul className="content-list">{closures.map(item => <li key={`${item.dojoId}:${item.input.date}:${item.input.slotId}`}><strong>{schoolName(item.dojoId)} · {item.input.date}</strong><p>Borrador local · Requiere confirmación{item.error ? ` · ${item.error}` : ''}</p><Link className="link" to={attendanceUrl(item.dojoId, item.input.date, item.input.slotId)}>Revisar y confirmar cierre</Link></li>)}</ul>}</section> : null}
    {staff ? <section className="card stack"><h3>Últimas asistencias recibidas</h3><p className="muted">Confirmaciones de envíos realizados desde este dispositivo.</p><ul className="content-list">{states.filter(row => row.state === 'received' && !attendance.some(draft => draft.dojoId === row.dojoId && draft.date === row.date && (draft.slotId ?? '') === row.slotId)).map(row => <li key={`${row.dojoId}:${row.date}:${row.slotId}`}>{schoolName(row.dojoId)} · {row.date} · Recibida {new Date(row.at).toLocaleString('es-CL')} <Link className="link" to={attendanceUrl(row.dojoId, row.date, row.slotId)}>Abrir</Link></li>)}</ul></section> : null}
    {staff ? <section className="card stack"><h3>Jornadas descargadas</h3><p className="muted">La copia corresponde a la descarga indicada; actualízala con conexión para recibir nuevos cupos, horarios y planes.</p>{prepared.length ? <ul className="content-list">{prepared.map(day => <li key={`${day.dojoId}:${day.date}`}><strong>{schoolName(day.dojoId)} · {day.date}</strong><p>{day.sessions.filter(session => session.slotId).length} clases · Descargada {new Date(day.savedAt).toLocaleString('es-CL')}</p><Link className="link" to={attendanceUrl(day.dojoId, day.date)}>Abrir jornada</Link></li>)}</ul> : <p>Prepara la jornada desde Asistencia para trabajar sin señal.</p>}</section> : null}
  </div>;
}
