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
  const [day, setDay] = useState<PreparedAttendanceDay | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selection = useRef('');
  selection.current = `${dojoId}:${date}`;

  useEffect(() => {
    let alive = true;
    setDay(null);
    setError(null);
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
      const prepared = await prepareAttendanceDay(dojoId, date);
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
      <p className="muted">Descarga las listas y los planes de todas las clases de la fecha seleccionada en este dispositivo.</p>
      <p role="status">
        {day
          ? `Disponible sin conexión · ${day.sessions.filter(session => session.slotId).length} clases y lista del día · Descargado ${new Date(day.savedAt).toLocaleString('es-CL')}`
          : 'Esta jornada aún no está preparada completa para trabajar sin señal.'}
      </p>
      <button className="button secondary" type="button" onClick={() => void prepare()} disabled={!online || busy}>
        {busy ? 'Preparando jornada…' : day ? 'Actualizar jornada descargada' : 'Preparar jornada sin conexión'}
      </button>
      {!online ? <p className="muted">Necesitas conexión para descargar o actualizar la jornada.</p> : null}
      {error ? <p className="alert error" role="alert">{error}</p> : null}
    </section>
  );
}
