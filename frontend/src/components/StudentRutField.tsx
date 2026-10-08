import { useState, type FormEvent } from 'react';
import { setStudentRut } from '../services/students.service';
import { apiErrorMessage } from '../utils/apiError';
import { formatRut, normalizeRut } from '../utils/rut';

type Props = {
  dojoId: string;
  studentId: string;
  rut: string | null | undefined;
  locked?: boolean;
  onSaved: (rut: string) => void;
};

export default function StudentRutField({ dojoId, studentId, rut, locked, onSaved }: Props) {
  const [editing, setEditing] = useState(!rut);
  const [value, setValue] = useState(rut ? formatRut(rut) : '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const normalized = normalizeRut(value);
    if (!normalized) {
      setError('El RUT no es válido. Revisa el número y el dígito verificador.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await setStudentRut(dojoId, studentId, normalized);
      onSaved(res.rut);
      setValue(formatRut(res.rut));
      setEditing(false);
    } catch (err) {
      setError(apiErrorMessage(err) ?? 'No se pudo guardar el RUT.');
    } finally {
      setSaving(false);
    }
  };

  if (!editing && rut) {
    return (
      <div>
        <div className="muted">RUT</div>
        <div style={{ fontWeight: 700, marginTop: 4 }}>
          {formatRut(rut)}{' '}
          {locked ? null : (
            <button className="button ghost small" type="button" onClick={() => setEditing(true)}>
              Corregir
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={e => void onSubmit(e)}>
      <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
        <label className="fieldLabel" style={{ margin: 0, flex: 1 }}>
          RUT
          <input
            className="input"
            autoComplete="off"
            maxLength={12}
            placeholder="12.345.678-9"
            value={value}
            onChange={e => setValue(e.target.value)}
            required
          />
        </label>
        <button className="button secondary" type="submit" disabled={saving}>
          {saving ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
      {!rut ? (
        <small className="muted">Sin RUT no se puede enviar la invitación.</small>
      ) : null}
      {error ? (
        <div className="alert error" role="alert" style={{ marginTop: 8 }}>
          {error}
        </div>
      ) : null}
    </form>
  );
}
