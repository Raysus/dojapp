import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export default function SyncCenterShortcut() {
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  const tatami = /\/attendance$/.test(pathname) && new URLSearchParams(search).get('tatami') === '1';
  if (!user || user.role === 'ADMIN' || tatami) return null;
  return <nav aria-label="Sincronización" style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}><Link className="link" to="/sincronizacion">Centro de sincronización</Link></nav>;
}
