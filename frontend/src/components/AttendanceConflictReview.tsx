import { useState } from 'react';
import type { AttendanceDraftItem } from '../platform/attendanceDraft';
import type { AttendanceReview } from '../platform/attendanceConflict';
import { attendanceStatusLabel } from '../platform/attendanceMark';

export default function AttendanceConflictReview({ review, date, busy, onResolve }: {
  review: AttendanceReview; date: string; busy: boolean;
  onResolve: (items: AttendanceDraftItem[]) => void;
}) {
  const [choices, setChoices] = useState<Record<string, 'local' | 'remote'>>({});
  const ready = review.conflicts.every(conflict => choices[conflict.local.userId]);
  const resolve = () => {
    if (!ready) return;
    const conflicts = new Map(review.conflicts.map(row => [row.local.userId, row]));
    onResolve(review.items.flatMap(row => {
      const conflict = conflicts.get(row.userId);
      if (!conflict) return [row];
      const selected = choices[row.userId] === 'remote' ? conflict.remote : conflict.local;
      if (!selected) return [];
      return [{ ...selected, version: conflict.remote?.version ?? null,
        baseline: { present: Boolean(conflict.remote?.present), late: Boolean(conflict.remote?.late) } }];
    }));
  };
  return (
    <section className="card" aria-labelledby="attendance-conflict-title">
      <h3 id="attendance-conflict-title">Revisar cambios de otro dispositivo</h3>
      <p>La asistencia del {date} cambió mientras trabajabas. Ambas copias se conservan hasta que decidas.</p>
      <p className="muted">Los cambios que no se contradicen se combinan automáticamente.</p>
      {review.conflicts.map(({ local, remote }) => (
        <fieldset key={local.userId} style={{ marginBottom: 12 }}>
          <legend>{local.name}</legend>
          {remote ? <label style={{ display: 'block' }}>
            <input type="radio" name={`conflict-${local.userId}`} checked={choices[local.userId] === 'local'}
              onChange={() => setChoices(prev => ({ ...prev, [local.userId]: 'local' }))} />{' '}
            Mi copia: {attendanceStatusLabel({ ...local, late: Boolean(local.late) })}
          </label> : null}
          <label style={{ display: 'block' }}>
            <input type="radio" name={`conflict-${local.userId}`} checked={choices[local.userId] === 'remote'}
              onChange={() => setChoices(prev => ({ ...prev, [local.userId]: 'remote' }))} />{' '}
            {remote ? `Otro dispositivo: ${attendanceStatusLabel({ ...remote, late: Boolean(remote.late) })}` : 'El alumno ya no está en esta lista: conservar la lista actual del servidor'}
          </label>
        </fieldset>
      ))}
      <button className="button" type="button" disabled={!ready || busy} onClick={resolve}>Guardar revisión y sincronizar</button>
    </section>
  );
}
