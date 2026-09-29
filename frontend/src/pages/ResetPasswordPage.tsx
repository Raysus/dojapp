import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import {
  checkPasswordToken,
  resetPasswordRequest,
  type PasswordTokenInfo,
} from '../services/auth.service';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import PublicShell from '../components/PublicShell';
import LoadingCard from '../components/ui/LoadingCard';
import { MIN_PASSWORD_LENGTH } from '../utils/password';
import '../styles/login.css';

function apiMessage(err: unknown, fallback: string) {
  if (axios.isAxiosError(err)) {
    const msg = (err.response?.data as { message?: string | string[] } | undefined)?.message;
    if (typeof msg === 'string') return msg;
  }
  return getNetworkErrorMessage(err) ?? fallback;
}

export default function ResetPasswordPage() {
  useDocumentTitle();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();

  const [info, setInfo] = useState<PasswordTokenInfo | null>(null);
  const [checking, setChecking] = useState(true);
  const [linkError, setLinkError] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) {
      setLinkError('Falta el enlace. Ábrelo desde el correo que te enviamos.');
      setChecking(false);
      return;
    }
    let mounted = true;
    checkPasswordToken(token)
      .then(data => mounted && setInfo(data))
      .catch(err => mounted && setLinkError(apiMessage(err, 'El enlace no es válido o ya venció.')))
      .finally(() => mounted && setChecking(false));
    return () => {
      mounted = false;
    };
  }, [token]);

  const isInvite = info?.purpose === 'INVITE';

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Usa al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      return;
    }
    if (password !== confirm) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setSaving(true);
    try {
      const res = await resetPasswordRequest(token, password);
      navigate('/login', {
        replace: true,
        state: {
          email: res.email,
          notice: isInvite
            ? 'Listo, tu cuenta está activa. Entra con tu correo y la contraseña que elegiste.'
            : 'Contraseña actualizada. Entra con la nueva.',
        },
      });
    } catch (err) {
      setError(apiMessage(err, 'No se pudo guardar la contraseña.'));
    } finally {
      setSaving(false);
    }
  };

  if (checking) return <LoadingCard message="Revisando el enlace…" />;

  return (
    <PublicShell current="login">
      <div className="login-shell login-shell--single">
        <div className="login-card">
          {linkError ? (
            <div className="form">
              <h1 className="login-title">Enlace no válido</h1>
              <p className="error" role="alert">
                {linkError}
              </p>
              <Link className="btn" to="/recuperar" style={{ textAlign: 'center', textDecoration: 'none' }}>
                Pedir un enlace nuevo
              </Link>
              <div className="footer">
                <Link to="/login">Volver a entrar</Link>
              </div>
            </div>
          ) : (
            <>
              <h1 className="login-title">{isInvite ? 'Crea tu contraseña' : 'Nueva contraseña'}</h1>
              <p className="login-subtitle">
                {isInvite ? `Hola, ${info?.name}. ` : ''}
                Cuenta: <strong>{info?.email}</strong>
              </p>
              <form className="form" onSubmit={e => void onSubmit(e)}>
                <input type="email" value={info?.email ?? ''} autoComplete="username" readOnly hidden />
                <div className="field">
                  <label className="label" htmlFor="reset-password">
                    Contraseña (mín. {MIN_PASSWORD_LENGTH} caracteres)
                  </label>
                  <input
                    id="reset-password"
                    className="input"
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={MIN_PASSWORD_LENGTH}
                    required
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="reset-confirm">
                    Repite la contraseña
                  </label>
                  <input
                    id="reset-confirm"
                    className="input"
                    type="password"
                    value={confirm}
                    onChange={e => setConfirm(e.target.value)}
                    autoComplete="new-password"
                    minLength={MIN_PASSWORD_LENGTH}
                    required
                  />
                </div>
                {error ? (
                  <div className="error" role="alert">
                    {error}
                  </div>
                ) : null}
                <button className="btn" type="submit" disabled={saving}>
                  {saving ? 'Guardando…' : isInvite ? 'Crear contraseña' : 'Guardar contraseña'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </PublicShell>
  );
}
