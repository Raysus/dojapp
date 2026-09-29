import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { forgotPasswordRequest } from '../services/auth.service';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import PublicShell from '../components/PublicShell';
import '../styles/login.css';

export default function ForgotPasswordPage() {
  useDocumentTitle();
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSending(true);
    try {
      await forgotPasswordRequest(email.trim());
      setSent(true);
    } catch (err) {
      setError(getNetworkErrorMessage(err) ?? 'No pudimos procesar la solicitud. Intenta de nuevo.');
    } finally {
      setSending(false);
    }
  };

  return (
    <PublicShell current="login">
      <div className="login-shell login-shell--single">
        <div className="login-card">
          <h1 className="login-title">Recuperar contraseña</h1>
          <p className="login-subtitle">
            Escribe el correo de tu cuenta y te enviamos un enlace para elegir una nueva.
          </p>

          {sent ? (
            <div className="form">
              <p className="login-notice" role="status">
                Si el correo está registrado, te llegará un enlace en unos minutos. Vale 1 hora. Revisa
                también la carpeta de spam.
              </p>
              <Link className="btn" to="/login" style={{ textAlign: 'center', textDecoration: 'none' }}>
                Volver a entrar
              </Link>
            </div>
          ) : (
            <form className="form" onSubmit={e => void onSubmit(e)}>
              <div className="field">
                <label className="label" htmlFor="forgot-email">
                  Email
                </label>
                <input
                  id="forgot-email"
                  className="input"
                  type="email"
                  placeholder="tu@correo.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>
              {error ? (
                <div className="error" role="alert">
                  {error}
                </div>
              ) : null}
              <button className="btn" type="submit" disabled={sending}>
                {sending ? 'Enviando…' : 'Enviar enlace'}
              </button>
              <div className="footer">
                <Link to="/login">Volver a entrar</Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </PublicShell>
  );
}
