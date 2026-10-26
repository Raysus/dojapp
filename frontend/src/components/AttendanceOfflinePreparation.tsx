import { useLayoutEffect } from 'react';
import { useSelectionReset } from '../hooks/useSelectionReset';
import { useAuth } from '../auth/AuthContext';
import { slotTimeLabel } from '../platform/schedule';
import { useEffect, useRef, useState } from 'react';
import { loadPreparedAttendanceDay, type PreparedAttendanceDay } from '../platform/attendanceDraft';
import { prepareAttendanceDay } from '../services/offlineAttendance.service';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';

type Props = {
  dojoId: string;
  date: string;
  online: boolean;
  onPrepared: (day: PreparedAttendanceDay) => void;
};

export default function AttendanceOfflinePreparation({ dojoId, date, online, onPrepared }: Props) {
  const { user } = useAuth();
  const [day, setDay] = useState<PreparedAttendanceDay | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selection = useRef('');
  useLayoutEffect(() => { selection.current = `${dojoId}:${date}`; }, [dojoId, date]);

  useSelectionReset([dojoId, date], () => {
    setDay(null);
    setError(null);
  });
  useEffect(() => {
    let alive = true;

    void loadPreparedAttendanceDay(dojoId, date).then(value => {
      if (alive) setDay(value);
    }).catch(() => {
      if (alive) setError('No se pudo comprobar la copia de esta jornada en el dispositivo.');
    });
    return () => { alive = false; };
  }, [dojoId, date]);

  const prepare = async () => {
    if (!online || busy) return;
    const target = selection.current;
    setBusy(true);
    setError(null);
    try {
      const prepared = await prepareAttendanceDay(dojoId, date, user?.sub);
      if (selection.current === target) {
        setDay(prepared);
        onPrepared(prepared);
      }
    } catch (err) {
      if (selection.current === target) {
        setError(getNetworkErrorMessage(err) ?? 'No se completó la descarga. Conecta el dispositivo y vuelve a preparar la jornada.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card" aria-labelledby="offline-day-title">
      <h3 id="offline-day-title">Jornada sin conexión</h3>
      <p className="muted">Descarga horarios, listas con recuperaciones confirmadas, planes y cierres de las clases de esta fecha. La copia no recibe cambios hasta actualizarla.</p>
      <p role="status">
        {day
          ? `Disponible sin conexión · ${day.sessions.filter(session => session.slotId).length} clases y lista del día · Descargado ${new Date(day.savedAt).toLocaleString('es-CL')}`
          : 'Esta jornada aún no está preparada completa para trabajar sin señal.'}
      </p>
      {day ? <ul className="content-list">{day.sessions.map(session => {
        const slot = day.slots.find(item => item.id === session.slotId);
        return <li key={session.slotId}><strong>{slot ? `${slot.name} · ${slotTimeLabel(slot)}` : 'Lista del día'}</strong><p className="muted">{session.items.length} alumnos · {session.items.filter(row => row.makeup).length} recuperaciones · {session.classPlan?.plan?.title ?? 'Sin plan asignado'}</p><span className="pill">Descargado</span></li>;
      })}</ul> : null}
      <button className="button secondary" type="button" onClick={() => void prepare()} disabled={!online || busy}>
        {busy ? 'Preparando jornada…' : day ? 'Actualizar jornada descargada' : 'Preparar jornada sin conexión'}
      </button>
      {!online ? <p className="muted">Necesitas conexión para descargar o actualizar la jornada.</p> : null}
      {error ? <p className="alert error" role="alert">{error}</p> : null}
    </section>
  );
}
