import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { CLASS_REQUESTS_CHANGED, listQueuedClassRequests } from '../platform/classRequestsOffline';
import { syncClassRequests } from '../services/classRequestsSync.service';

export default function ClassRequestsSyncNotice() {
  const { user } = useAuth();
  const actorId = user?.sub ?? '';
  const online = useNetworkStatus();
  const [state, setState] = useState({ actorId: '', count: 0, error: false });
  const count = state.actorId === actorId ? state.count : 0;
  const error = state.actorId === actorId && state.error;
  useEffect(() => {
    if (!actorId) return;
    let alive = true;
    const refresh = async () => {
      try { const rows = await listQueuedClassRequests(actorId); if (alive) { setState({ actorId, count: rows.length, error: false }); } }
      catch { if (alive) setState(previous => ({ actorId, count: previous.actorId === actorId ? previous.count : 0, error: true })); }
    };
    const update = () => {
      void refresh();
      if (online) void syncClassRequests(actorId).then(refresh).catch(() => { if (alive) setState(previous => ({ actorId, count: previous.actorId === actorId ? previous.count : 0, error: true })); });
    };
    update();
    const visible = () => { if (document.visibilityState === 'visible') update(); };
    const timer = window.setInterval(visible, 30000);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener(CLASS_REQUESTS_CHANGED, update); window.addEventListener('storage', update); window.addEventListener('focus', update);
    return () => { alive = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', visible); window.removeEventListener(CLASS_REQUESTS_CHANGED, update); window.removeEventListener('storage', update); window.removeEventListener('focus', update); };
  }, [actorId, online]);
  if (!actorId || (!count && !error && user?.role !== 'STUDENT' && user?.role !== 'GUARDIAN')) return null;
  return <div className="networkBanner" role="status"><Link className="link" to="/avisos">Avisos y recuperaciones</Link>
    {count ? ` · ${count} ${count === 1 ? 'envío pendiente' : 'envíos pendientes'} en este dispositivo.` : ''}
    {error ? ' · No se pudo comprobar la cola local. Revisa tus avisos.' : ''}
  </div>;
}
