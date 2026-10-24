import { useEffect, useState, type FormEvent } from 'react';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import {
  addGuardian,
  listGuardians,
  removeGuardian,
  sendGuardianLink,
  type Guardian,
} from '../services/guardians.service';
import { apiErrorMessage } from '../utils/apiError';

const emptyForm = { name: '', email: '', relation: '', password: '' };

export default function GuardiansCard({
  dojoId,
  studentId,
  studentName,
  onChanged,
}: {
  dojoId: string;
  studentId: string;
  studentName?: string;
  onChanged?: () => void;
}) {
  const [guardians, setGuardians] = useState<Guardian[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    listGuardians(dojoId, studentId)
      .then(rows => alive && setGuardians(rows))
      .catch(() => alive && setNotice({ ok: false, text: 'No se pudieron cargar los apoderados.' }))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [dojoId, studentId]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await addGuardian(dojoId, studentId, {
        name: form.name.trim(),
        email: form.email.trim(),
        relation: form.relation.trim() || undefined,
        password: form.password.trim() || undefined,
      });
      setGuardians(res.guardians);
      onChanged?.();
      setForm(emptyForm);
      setAdding(false);
      setNotice({
        ok: res.invitation !== 'failed',
        text:
          res.invitation === 'sent'
            ? 'Apoderado vinculado. Se envió un correo para crear su contraseña.'
            : res.invitation === 'failed'
              ? 'Apoderado vinculado, pero no se pudo enviar el correo. Reenvía el enlace más tarde.'
              : 'Apoderado vinculado. Puede acceder a «Mi familia» desde su cuenta existente.',
      });
    } catch (err) {
      setNotice({
        ok: false,
        text: apiErrorMessage(err) ?? getNetworkErrorMessage(err) ?? 'No se pudo agregar al apoderado/a.',
      });
    } finally {
      setSaving(false);
    }
  };

  const onRemove = async (g: Guardian) => {
    if (!window.confirm(`¿Desvincular a ${g.name}? Dejará de ver el avance de ${studentName ?? 'este alumno'}.`)) return;
    try {
      setGuardians(await removeGuardian(dojoId, studentId, g.id));
      onChanged?.();
    } catch (err) {
      setNotice({ ok: false, text: apiErrorMessage(err) ?? 'No se pudo desvincular.' });
    }
  };

  const onSendLink = async (g: Guardian) => {
    setNotice(null);
    try {
      const res = await sendGuardianLink(dojoId, studentId, g.id);
      setNotice({
        ok: true,
        text: res.kind === 'invite' ? `Invitación reenviada a ${res.email}.` : `Enlace para cambiar la contraseña enviado a ${res.email}.`,
      });
    } catch (err) {
      setNotice({ ok: false, text: apiErrorMessage(err) ?? 'No se pudo enviar el correo.' });
    }
  };

  return (
    <div className="card">
      <div className="dojo-cardHeader">
        <div>
          <h3 style={{ margin: 0 }}>Apoderados</h3>
          <p className="muted" style={{ marginTop: 6 }}>
            Ven el avance, las clases y los avisos de examen, y responden las autorizaciones. No ven a otros alumnos
            ni la ficha del sensei.
          </p>
        </div>
        {!adding ? (
          <button className="button secondary" type="button" onClick={() => setAdding(true)}>
            + Apoderado/a
          </button>
        ) : null}
      </div>

      {notice ? (
        <div className={`alert ${notice.ok ? 'success' : 'error'}`} style={{ marginTop: 12 }}>
          {notice.text}
        </div>
      ) : null}

      {loading ? (
        <p className="muted" style={{ marginTop: 12 }}>
          Cargando…
        </p>
      ) : guardians.length ? (
        <ul className="guardianList">
          {guardians.map(g => (
            <li key={g.id}>
              <div>
                <strong>{g.name}</strong>
                {g.paymentResponsible ? (
                  <span className="pill">Responsable de pagos</span>
                ) : null}
                {g.relation ? (
                  <span className="muted"> · {g.relation}</span>
                ) : null}
                <div className="muted" style={{ fontSize: 13 }}>
                  {g.email} · {g.signedIn ? 'ya entró' : 'aún no entra'}
                </div>
              </div>
              <div className="actionBar">
                {!g.signedIn ? (
                  <button className="button ghost" type="button" onClick={() => void onSendLink(g)}>
                    Reenviar invitación
                  </button>
                ) : null}
                <button className="button ghost" type="button" onClick={() => void onRemove(g)}>
                  Desvincular
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : !adding ? (
        <p className="muted" style={{ marginTop: 12 }}>
          Sin apoderados. Para alumnos menores, agrega a quien lo trae a clases.
        </p>
      ) : null}

      {adding ? (
        <form className="form" style={{ marginTop: 12 }} onSubmit={e => void onSubmit(e)}>
          <div className="formGrid">
            <label className="fieldLabel">
              Nombre
              <input
                className="input"
                required
                minLength={2}
                maxLength={120}
                autoComplete="off"
                value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })}
              />
            </label>
            <label className="fieldLabel">
              Correo
              <input
                className="input"
                type="email"
                required
                autoComplete="off"
                value={form.email}
                onChange={e => setForm({ ...form, email: e.target.value })}
              />
            </label>
            <label className="fieldLabel">
              Relación
              <input
                className="input"
                maxLength={40}
                placeholder="Madre, padre, tutor/a…"
                value={form.relation}
                onChange={e => setForm({ ...form, relation: e.target.value })}
              />
            </label>
            <label className="fieldLabel">
              Contraseña temporal (opcional)
              <input
                className="input"
                type="text"
                minLength={6}
                maxLength={100}
                autoComplete="new-password"
                placeholder="Si no, le llega un correo"
                value={form.password}
                onChange={e => setForm({ ...form, password: e.target.value })}
              />
            </label>
          </div>
          <p className="muted" style={{ fontSize: 13, marginTop: 8 }}>
            Si ya tiene cuenta en Dojirapp (alumno, profesor o instructor), usa ese mismo correo: verá «Mi
            familia» en su cuenta, sin crear otra.
          </p>
          <div className="actionBar" style={{ marginTop: 12 }}>
            <button className="button" type="submit" disabled={saving}>
              {saving ? 'Guardando…' : 'Vincular'}
            </button>
            <button
              className="button ghost"
              type="button"
              onClick={() => {
                setAdding(false);
                setForm(emptyForm);
              }}
            >
              Cancelar
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
