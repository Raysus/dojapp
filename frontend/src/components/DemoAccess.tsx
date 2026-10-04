import { useCallback, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { homeForRole, type DemoRole } from '../platform/demo';
import { demoSessionRequest, type DemoVisitor } from '../services/auth.service';
import { apiErrorMessage } from '../utils/apiError';
import { Sheet } from './AppUi';

const CHOICES: Array<{ role: DemoRole; title: string; text: string }> = [
  {
    role: 'profesor',
    title: 'Profesor',
    text: 'La escuela completa: lista, exámenes, material y mensualidades.',
  },
  {
    role: 'alumno',
    title: 'Alumno',
    text: 'Tu grado, tu asistencia, el aviso de examen y la mensualidad.',
  },
  {
    role: 'apoderado',
    title: 'Apoderado',
    text: 'Una mamá con dos hijos en la escuela: grado, asistencia y autorizaciones.',
  },
];

/** Only on the visitor's own device, so they don't type it again next time. */
const VISITOR_KEY = 'dojirapp.demoVisitor';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const EMPTY_VISITOR: DemoVisitor = { name: '', email: '', dojoName: '', privacyOk: false, contactOk: false };

function loadVisitor(): DemoVisitor {
  try {
    const saved = JSON.parse(localStorage.getItem(VISITOR_KEY) ?? 'null') as Partial<DemoVisitor> | null;
    if (saved?.name && saved.email) return { ...EMPTY_VISITOR, ...saved, privacyOk: true };
  } catch {
    // Ignore unreadable storage.
  }
  return EMPTY_VISITOR;
}

function saveVisitor(visitor: DemoVisitor) {
  try {
    localStorage.setItem(VISITOR_KEY, JSON.stringify(visitor));
  } catch {
    // Private mode: they'll just type it again.
  }
}

export function DemoButton({ className = 'button secondary', label = 'Ver demo' }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<DemoRole | null>(null);
  const [error, setError] = useState('');
  const [visitor, setVisitor] = useState<DemoVisitor>(EMPTY_VISITOR);
  const [editing, setEditing] = useState(true);
  const chosenRole = useRef<DemoRole>('profesor');
  const { login } = useAuth();
  const navigate = useNavigate();

  const show = () => {
    const saved = loadVisitor();
    setVisitor(saved);
    setEditing(!saved.privacyOk);
    setOpen(true);
  };

  const close = useCallback(() => {
    setOpen(false);
    setError('');
  }, []);

  const enter = async (event: FormEvent) => {
    event.preventDefault();
    const role = chosenRole.current;
    if (!visitor.privacyOk) {
      setError('Para entrar, acepta la política de privacidad.');
      return;
    }
    const clean: DemoVisitor = {
      ...visitor,
      name: visitor.name.trim(),
      email: visitor.email.trim(),
      dojoName: visitor.dojoName?.trim() || undefined,
    };
    setBusy(role);
    setError('');
    try {
      const user = login(await demoSessionRequest(role, clean));
      if (!user) throw new Error('No se pudo abrir la demo');
      saveVisitor(clean);
      navigate(homeForRole(user.role));
    } catch (err) {
      setError(
        getNetworkErrorMessage(err) ?? apiErrorMessage(err) ?? 'No se pudo abrir la demo. Prueba de nuevo.',
      );
    } finally {
      setBusy(null);
    }
  };

  const set = (patch: Partial<DemoVisitor>) => setVisitor(prev => ({ ...prev, ...patch }));
  const ready =
    visitor.privacyOk && visitor.name.trim().length >= 2 && EMAIL_PATTERN.test(visitor.email.trim());

  return (
    <>
      <button type="button" className={className} onClick={show}>
        {label}
      </button>
      {open
        ? createPortal(
            <Sheet title="Escuela de ejemplo" onClose={close}>
              <p className="demoIntro">
                Una escuela inventada para recorrer. Los cambios no se guardan.
              </p>
              <form onSubmit={e => void enter(e)}>
                {editing ? (
                  <div className="demoVisitor">
                    <p className="demoVisitor-lead">Antes de entrar, cuéntanos quién eres.</p>
                    <label className="fieldLabel">
                      Nombre
                      <input
                        className="input"
                        value={visitor.name}
                        onChange={e => set({ name: e.target.value })}
                        autoComplete="name"
                        minLength={2}
                        maxLength={80}
                        required
                      />
                    </label>
                    <label className="fieldLabel">
                      Correo
                      <input
                        className="input"
                        type="email"
                        value={visitor.email}
                        onChange={e => set({ email: e.target.value })}
                        autoComplete="email"
                        maxLength={160}
                        required
                      />
                    </label>
                    <label className="fieldLabel">
                      Tu escuela (opcional)
                      <input
                        className="input"
                        value={visitor.dojoName ?? ''}
                        onChange={e => set({ dojoName: e.target.value })}
                        autoComplete="organization"
                        maxLength={120}
                      />
                    </label>
                    <label className="demoConsent">
                      <input
                        type="checkbox"
                        checked={visitor.privacyOk}
                        onChange={e => set({ privacyOk: e.target.checked })}
                        required
                      />
                      <span>
                        Acepto la{' '}
                        <a href="/privacy" target="_blank" rel="noreferrer">
                          Política de privacidad
                        </a>{' '}
                        y que Dojirapp guarde estos datos para saber quién visita la demo.
                      </span>
                    </label>
                    <label className="demoConsent">
                      <input
                        type="checkbox"
                        checked={visitor.contactOk}
                        onChange={e => set({ contactOk: e.target.checked })}
                      />
                      <span>Quiero que me escriban para contarme de Dojirapp (opcional).</span>
                    </label>
                  </div>
                ) : (
                  <p className="demoVisitor-saved">
                    Entras como <strong>{visitor.name}</strong> ({visitor.email}).{' '}
                    <button type="button" className="demoVisitor-edit" onClick={() => setEditing(true)}>
                      Cambiar
                    </button>
                  </p>
                )}
                {!ready ? (
                  <p className="demoVisitor-hint">Completa tus datos y acepta la política para entrar.</p>
                ) : null}
                <div className={`demoChoices${ready ? '' : ' is-locked'}`}>
                  {CHOICES.map(choice => (
                    <button
                      key={choice.role}
                      type="submit"
                      className="demoChoice"
                      disabled={busy !== null || !ready}
                      onClick={() => {
                        chosenRole.current = choice.role;
                      }}
                    >
                      <strong>{busy === choice.role ? 'Entrando…' : `Entrar como ${choice.title.toLowerCase()}`}</strong>
                      <span>{choice.text}</span>
                    </button>
                  ))}
                </div>
              </form>
              {error ? (
                <div className="alert error" role="alert">
                  {error}
                </div>
              ) : null}
            </Sheet>,
            document.body,
          )
        : null}
    </>
  );
}
