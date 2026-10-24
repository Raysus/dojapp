import { useEffect, useState } from 'react';
import { getMyProfile, resendEmailVerification } from '../services/users.service';
import { apiErrorMessage } from '../utils/apiError';

/** Asks the sensei to confirm their email; until then the school cannot send invitations. */
export default function EmailVerifyNotice() {
  const [email, setEmail] = useState<string | null>(null);
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    getMyProfile()
      .then(profile => mounted && profile.emailVerified === false && setEmail(profile.email))
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, []);

  if (!email) return null;

  const resend = async () => {
    setState('sending');
    setError('');
    try {
      const res = await resendEmailVerification();
      if (res.alreadyVerified) {
        setEmail(null);
        return;
      }
      setState('sent');
    } catch (err) {
      setState('idle');
      setError(apiErrorMessage(err) ?? 'No se pudo enviar el correo. Intenta de nuevo en unos minutos.');
    }
  };

  return (
    <div className="alert warning emailVerifyNotice" role="status">
      <p>
        <strong>Confirma tu correo</strong> para invitar a tu equipo, alumnos y apoderados. Te enviamos el
        enlace a <strong>{email}</strong>.
      </p>
      {state === 'sent' ? (
        <p>Enlace enviado. Revisa tu correo y la carpeta de spam.</p>
      ) : (
        <button className="button small" type="button" onClick={() => void resend()} disabled={state === 'sending'}>
          {state === 'sending' ? 'Enviando…' : 'Reenviar enlace'}
        </button>
      )}
      {error ? <p role="alert">{error}</p> : null}
    </div>
  );
}
