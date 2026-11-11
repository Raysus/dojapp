import { useState } from 'react';
import { apiErrorMessage } from '../utils/apiError';
import { todayInChile } from '../utils/eventFormat';
import { markTrialAttendance, type TrialAttendance } from '../services/schoolDay.service';

export default function TrialAttendanceControl({ dojoId, id, day, status, onSaved }: {
  dojoId: string;
  id: string;
  day: string | null;
  status: TrialAttendance | null;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!day || day > todayInChile()) return null;

  async function save(value: TrialAttendance) {
    if (!day) return;
    setBusy(true);
    setError('');
    try {
      await markTrialAttendance(dojoId, id, day, value);
      onSaved();
    } catch (cause) {
      setError(apiErrorMessage(cause) ?? 'No se pudo registrar la asistencia a la prueba.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="stack">
    <label className="fieldLabel">
      Asistencia a la prueba
      <select className="input" value={status ?? 'PENDING'} disabled={busy}
        onChange={event => void save(event.target.value as TrialAttendance)}>
        <option value="PENDING">Sin registrar</option>
        <option value="ATTENDED">Asistió</option>
        <option value="MISSED">No asistió</option>
      </select>
    </label>
    {error && <p className="alert error" role="alert">{error}</p>}
  </div>;
}
