import { useEffect, useState, type FormEvent } from 'react';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { ageFromBirthDate } from '../platform/age';
import {
  getStudentProfile,
  saveStudentProfile,
  type StudentProfile,
} from '../services/studentCare.service';
import { apiErrorMessage } from '../utils/apiError';

type Form = {
  phone: string;
  birthDate: string;
  emergencyName: string;
  emergencyPhone: string;
  medicalNotes: string;
  privateNotes: string;
};

function toForm(p: StudentProfile | null): Form {
  return {
    phone: p?.phone ?? '',
    birthDate: p?.birthDate ?? '',
    emergencyName: p?.emergencyName ?? '',
    emergencyPhone: p?.emergencyPhone ?? '',
    medicalNotes: p?.medicalNotes ?? '',
    privateNotes: p?.privateNotes ?? '',
  };
}

export default function StudentProfileCard({ dojoId, studentId }: { dojoId: string; studentId: string }) {
  const [form, setForm] = useState<Form>(toForm(null));
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [selfEmergency, setSelfEmergency] = useState<{ name: string; phone: string } | null>(null);
  const [sharedLocked, setSharedLocked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    getStudentProfile(dojoId, studentId)
      .then(p => {
        if (!alive) return;
        setForm(toForm(p));
        setUpdatedAt(p.updatedAt);
        setSharedLocked(Boolean(p.sharedLocked));
        setSelfEmergency(
          p.selfEmergencyName || p.selfEmergencyPhone
            ? { name: p.selfEmergencyName ?? '', phone: p.selfEmergencyPhone ?? '' }
            : null,
        );
      })
      .catch(() => alive && setNotice({ ok: false, text: 'No se pudo cargar la ficha.' }))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [dojoId, studentId]);

  const set = (key: keyof Form) => (e: { target: { value: string } }) =>
    setForm(prev => ({ ...prev, [key]: e.target.value }));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const saved = await saveStudentProfile(dojoId, studentId, {
        ...(sharedLocked ? {} : { phone: form.phone, birthDate: form.birthDate || null }),
        emergencyName: form.emergencyName,
        emergencyPhone: form.emergencyPhone,
        medicalNotes: form.medicalNotes,
        privateNotes: form.privateNotes,
      });
      setForm(toForm(saved));
      setUpdatedAt(saved.updatedAt);
      setNotice({
        ok: true,
        text: 'Ficha guardada. Salud y contacto de emergencia quedan en el teléfono para el tatami.',
      });
    } catch (err) {
      setNotice({
        ok: false,
        text: apiErrorMessage(err) ?? getNetworkErrorMessage(err) ?? 'No se pudo guardar la ficha.',
      });
    } finally {
      setSaving(false);
    }
  };

  const age = form.birthDate ? ageFromBirthDate(form.birthDate) : null;

  return (
    <div className="card">
      <div className="dojo-cardHeader">
        <div>
          <h3 style={{ margin: 0 }}>Ficha del sensei</h3>
          <p className="muted" style={{ marginTop: 6 }}>
            Solo la ven profesores e instructores. Registra solo lo necesario para la seguridad en el tatami.
          </p>
        </div>
        {age !== null ? <span className="pill">{age} años</span> : null}
      </div>

      {loading ? (
        <p className="muted" style={{ marginTop: 12 }}>
          Cargando ficha…
        </p>
      ) : (
        <form className="form" onSubmit={e => void onSubmit(e)} style={{ marginTop: 12 }}>
          <div className="formGrid">
            <label className="fieldLabel">
              Teléfono del alumno
              <input
                className="input"
                type="tel"
                inputMode="tel"
                value={form.phone}
                onChange={set('phone')}
                maxLength={32}
                placeholder="+56 9 1234 5678"
                readOnly={sharedLocked}
              />
            </label>
            <label className="fieldLabel">
              Fecha de nacimiento
              <input
                className="input"
                type="date"
                value={form.birthDate}
                onChange={set('birthDate')}
                readOnly={sharedLocked}
              />
            </label>
            {sharedLocked ? (
              <p className="muted" style={{ margin: 0, gridColumn: '1 / -1', fontSize: 13 }}>
                También entrena en otra escuela: el teléfono y la fecha de nacimiento los cambia él desde su cuenta.
              </p>
            ) : null}
            <label className="fieldLabel">
              Contacto de emergencia
              <input
                className="input"
                value={form.emergencyName}
                onChange={set('emergencyName')}
                maxLength={120}
                placeholder="Ej. Mamá · Carolina"
              />
            </label>
            <label className="fieldLabel">
              Teléfono de emergencia
              <input
                className="input"
                type="tel"
                inputMode="tel"
                value={form.emergencyPhone}
                onChange={set('emergencyPhone')}
                maxLength={32}
                placeholder="+56 9 8765 4321"
              />
            </label>
          </div>
          {selfEmergency && !form.emergencyName && !form.emergencyPhone ? (
            <div className="alert" style={{ marginTop: 12 }}>
              El alumno anotó en su cuenta: {selfEmergency.name || 'contacto'}
              {selfEmergency.phone ? ` · ${selfEmergency.phone}` : ''}. Se usa en el tatami
              mientras la escuela no registre otro.{' '}
              <button
                className="button ghost small"
                type="button"
                onClick={() =>
                  setForm(prev => ({
                    ...prev,
                    emergencyName: selfEmergency.name,
                    emergencyPhone: selfEmergency.phone,
                  }))
                }
              >
                Copiar a la ficha
              </button>
            </div>
          ) : null}
          <label className="fieldLabel" style={{ marginTop: 12 }}>
            Salud y lesiones (se ve en el tatami)
            <textarea
              className="input"
              rows={3}
              value={form.medicalNotes}
              onChange={set('medicalNotes')}
              maxLength={1000}
              placeholder="Ej. Asma: inhalador en la mochila. Rodilla derecha operada, sin saltos."
            />
          </label>
          <label className="fieldLabel" style={{ marginTop: 12 }}>
            Notas privadas
            <textarea
              className="input"
              rows={3}
              value={form.privateNotes}
              onChange={set('privateNotes')}
              maxLength={4000}
              placeholder="Cómo aprende, qué lo motiva, en qué está trabajando…"
            />
          </label>
          <div className="actionBar" style={{ marginTop: 14 }}>
            <button className="button" type="submit" disabled={saving}>
              {saving ? 'Guardando…' : 'Guardar ficha'}
            </button>
            {updatedAt ? (
              <span className="muted" style={{ fontSize: 13 }}>
                Actualizada el{' '}
                {new Date(updatedAt).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
            ) : null}
          </div>
        </form>
      )}

      {notice ? (
        <div className={`alert ${notice.ok ? 'success' : 'error'}`} role="status" style={{ marginTop: 12 }}>
          {notice.text}
        </div>
      ) : null}
    </div>
  );
}
