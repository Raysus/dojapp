import { useSelectionReset } from '../hooks/useSelectionReset';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import FamilyClassRequestsCard from '../components/FamilyClassRequestsCard';
import PageHeader from '../components/ui/PageHeader';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { getMyChildren } from '../services/guardians.service';
import { getMyProfile } from '../services/users.service';
import { getMySchedule } from '../services/schedule.service';
import { listClassRequests } from '../services/classRequests.service';
import { loadClassRequestTargets, saveClassRequestTargets, saveClassRequestsCache, type ClassRequestTarget } from '../platform/classRequestsOffline';
import { prepareClassRequestsShell } from '../platform/offlineShell';
import { apiErrorMessage } from '../utils/apiError';

export default function ClassRequestsPage() {
  const { user } = useAuth();
  const actorId = user?.sub ?? '';
  const online = useNetworkStatus();
  const [targets, setTargets] = useState<ClassRequestTarget[]>([]);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const selected = `${params.get('dojo') ?? ''}:${params.get('alumno') ?? ''}`;
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [preparedAt, setPreparedAt] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  useSelectionReset([actorId, user?.role, user?.name, online], () => {
    setTargets([]);
    setSavedAt(null);
    setPreparedAt(null);
    setLoading(true);
    setError(null);
  });
  useEffect(() => {
    let alive = true;

    void (async () => {
      try {
        const cache = await loadClassRequestTargets(actorId);
        if (!alive) return;
        if (cache) { setTargets(cache.items); setSavedAt(cache.savedAt); setPreparedAt(cache.preparedAt ?? null); }
        if (online) {
          const rows: ClassRequestTarget[] = user?.role === 'STUDENT'
            ? await Promise.all([getMySchedule(), getMyProfile()]).then(([schedule, profile]) => profile.dojos.filter(school => school.role === 'STUDENT').map(school => ({ dojoId: school.id, dojoName: school.name, studentId: actorId, name: profile.name, slots: schedule.find(block => block.dojoId === school.id)?.slots ?? [] })))
            : (await getMyChildren()).flatMap(child => child.dojos.map(school => ({ dojoId: school.dojoId, dojoName: school.dojoName, studentId: child.studentId, name: child.name, slots: school.schedule?.slots ?? [] })));
          if (!alive) return;
          await saveClassRequestTargets(actorId, rows);
          setTargets(rows);
        }
      } catch (err) { if (alive) setError(apiErrorMessage(err) ?? 'No se pudo actualizar. Puedes usar las escuelas guardadas en este dispositivo.'); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [actorId, user?.role, user?.name, online]);
  const key = (item: ClassRequestTarget) => `${item.dojoId}:${item.studentId}`;
  const requested = params.has('dojo') && params.has('alumno');
  const target = targets.find(item => key(item) === selected) ?? (requested ? undefined : targets[0]);
  const prepare = async () => {
    setBusy(true); setError(null); setMessage(null);
    try {
      const lists = await Promise.all(targets.map(async item => ({ item, rows: await listClassRequests(item.dojoId, item.studentId) })));
      for (const { item, rows } of lists) await saveClassRequestsCache(actorId, item.dojoId, item.studentId, rows);
      await prepareClassRequestsShell();
      const stamp = new Date().toISOString();
      await saveClassRequestTargets(actorId, targets, stamp);
      setSavedAt(stamp); setPreparedAt(stamp);
      setMessage('Avisos preparados para abrir sin conexión en este dispositivo mientras tu sesión siga vigente.');
    } catch (err) { setError(apiErrorMessage(err) ?? (err instanceof Error ? err.message : 'No se completó la preparación. Vuelve a intentarlo con conexión.')); }
    finally { setBusy(false); }
  };
  return <div className="stack">
    <PageHeader title="Avisos y recuperaciones" subtitle="Guarda avisos sin conexión y consulta los registros recibidos por tu escuela." />
    {targets.length > 1 || (requested && targets.length > 0) ? <label>Alumno y escuela<select className="input" value={target ? key(target) : ''} onChange={e => {
      const next = targets.find(item => key(item) === e.target.value);
      if (next) {
        navigate({
          search: `?${new URLSearchParams({ dojo: next.dojoId, alumno: next.studentId })}`,
          hash: window.location.hash,
        }, { replace: true });
      }
    }}><option value="" disabled>Selecciona un alumno y una escuela</option>{targets.map(item => <option key={key(item)} value={key(item)}>{item.name} · {item.dojoName}</option>)}</select></label> : null}
    <section className="card stack"><h3>Preparar avisos sin conexión</h3>
      <p className="muted">Descarga las escuelas, horarios y avisos de tu cuenta. Los nuevos avisos se enviarán al volver la conexión con esta misma cuenta abierta.</p>
      {savedAt ? <p>Datos guardados: {new Date(savedAt).toLocaleString('es-CL')}. Prepara la pantalla para poder reabrirla sin señal.</p> : null}
      <button className="button secondary" type="button" disabled={!online || loading || busy || !targets.length} onClick={() => void prepare()}>{busy ? 'Preparando avisos…' : 'Preparar avisos sin conexión'}</button>
      {preparedAt ? <p role="status">Pantalla preparada para abrir sin conexión: {new Date(preparedAt).toLocaleString('es-CL')}.</p> : null}
      {!online ? <p role="status">Sin conexión. Trabajando con la copia de esta cuenta.</p> : null}
    </section>
    {loading ? <p role="status">Cargando escuelas…</p> : null}
    {target ? <div className="stack"><h2>{target.name} · {target.dojoName}</h2><FamilyClassRequestsCard key={`${actorId}:${key(target)}`} dojoId={target.dojoId} studentId={target.studentId} slots={target.slots} standalone /></div> : !loading ? <p>{targets.length ? 'Selecciona el alumno y la escuela para abrir el formulario.' : 'No hay escuelas guardadas para esta cuenta. Abre esta pantalla con conexión para prepararla.'}</p> : null}
    {error ? <p className="alert error" role="alert">{error}</p> : null}{message ? <p role="status">{message}</p> : null}
  </div>;
}
