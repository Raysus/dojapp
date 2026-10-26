import { useSelectionReset } from '../hooks/useSelectionReset';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { dojoIdFromPath, useCurrentDojo } from '../platform/currentDojo';
import { ATTENDANCE_DRAFTS_CHANGED, listPendingAttendanceDrafts } from '../platform/attendanceDraft';

export default function PendingAttendanceNotice() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const currentDojo = useCurrentDojo();
  const dojoId = dojoIdFromPath(pathname) ?? currentDojo?.id;
  const [count, setCount] = useState(0);

  useSelectionReset([dojoId, user?.role, user?.sub], () => {
    setCount(0);
  });
  useEffect(() => {
    let alive = true;
    let revision = 0;

    if (user?.role !== 'PROFESSOR' || !dojoId) return;
    const refresh = () => {
      const request = ++revision;
      void listPendingAttendanceDrafts(dojoId).then(drafts => {
        if (alive && request === revision) setCount(drafts.length);
      }).catch(() => {
        if (alive && request === revision) setCount(0);
      });
    };
    refresh();
    window.addEventListener(ATTENDANCE_DRAFTS_CHANGED, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      alive = false;
      window.removeEventListener(ATTENDANCE_DRAFTS_CHANGED, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [dojoId, user?.role, user?.sub]);

  if (!count || user?.role !== 'PROFESSOR' || !dojoId || pathname === `/dojos/${dojoId}/attendance`) return null;

  return (
    <div className="networkBanner" role="status">
      {count} {count === 1 ? 'lista de asistencia pendiente' : 'listas de asistencia pendientes'} de sincronizar en esta escuela.{' '}
      <Link className="link" to={`/dojos/${dojoId}/attendance`}>Revisar asistencias</Link>
    </div>
  );
}
