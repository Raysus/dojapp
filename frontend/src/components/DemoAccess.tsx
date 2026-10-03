import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { homeForRole, type DemoRole } from '../platform/demo';
import { demoSessionRequest } from '../services/auth.service';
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

export function DemoButton({ className = 'button secondary', label = 'Ver demo' }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<DemoRole | null>(null);
  const [error, setError] = useState('');
  const { login } = useAuth();
  const navigate = useNavigate();
  const close = useCallback(() => {
    setOpen(false);
    setError('');
  }, []);

  const enter = async (role: DemoRole) => {
    setBusy(role);
    setError('');
    try {
      const user = login(await demoSessionRequest(role));
      if (!user) throw new Error('No se pudo abrir la demo');
      navigate(homeForRole(user.role));
    } catch (err) {
      setError(
        getNetworkErrorMessage(err) ?? apiErrorMessage(err) ?? 'No se pudo abrir la demo. Prueba de nuevo.',
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open
        ? createPortal(
            <Sheet title="Escuela de ejemplo" onClose={close}>
              <p className="demoIntro">
                Dojo Kaizen es una escuela inventada, con alumnos y apoderados de ejemplo. Puedes
                recorrer todo; los cambios no se guardan.
              </p>
              <div className="demoChoices">
                {CHOICES.map(choice => (
                  <button
                    key={choice.role}
                    type="button"
                    className="demoChoice"
                    disabled={busy !== null}
                    onClick={() => void enter(choice.role)}
                  >
                    <strong>{busy === choice.role ? 'Entrando…' : `Entrar como ${choice.title.toLowerCase()}`}</strong>
                    <span>{choice.text}</span>
                  </button>
                ))}
              </div>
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
