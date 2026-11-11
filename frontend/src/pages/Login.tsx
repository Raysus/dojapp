import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  isMfaChallenge,
  loginMfaRequest,
  loginRequest,
  type AuthTokens,
} from '../services/auth.service';
import { apiErrorMessage } from '../utils/apiError';
import { useAuth } from '../auth/AuthContext';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { APP_NAME, APP_TAGLINE } from '../brand';
import LoadingCard from '../components/ui/LoadingCard';
import PublicShell from '../components/PublicShell';
import { DemoButton } from '../components/DemoAccess';
import { qrLoginReturn } from '../platform/qrLoginReturn';
import { loginReturn } from '../platform/loginReturn';
import { homeForRole } from '../platform/demo';
import '../styles/login.css';

export default function Login() {
  useDocumentTitle();
  const location = useLocation();
  const routeState = (location.state ?? {}) as {
    email?: string;
    notice?: string;
    returnTo?: unknown;
    qrReturnTo?: unknown;
  };
  const returnTo = loginReturn(routeState.returnTo) ?? qrLoginReturn(routeState.qrReturnTo);
  const [email, setEmail] = useState(routeState.email ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  const navigate = useNavigate();
  const { login, user, loading: authLoading } = useAuth();

  if (authLoading) {
    return <LoadingCard message="Restaurando sesión…" />;
  }

  if (user) {
    return <Navigate to={returnTo ?? homeForRole(user.role)} replace />;
  }

  const finishLogin = (tokens: AuthTokens) => {
    const nextUser = login(tokens);
    if (!nextUser) {
      setError('Error al iniciar sesión');
      return;
    }
    navigate(returnTo ?? homeForRole(nextUser.role), { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    try {
      setLoading(true);
      const result = await loginRequest(email, password);
      if (isMfaChallenge(result)) {
        setMfaToken(result.mfa_token);
        setMfaCode('');
        return;
      }
      finishLogin(result);
    } catch (err) {
      setError(getNetworkErrorMessage(err) ?? 'Credenciales inválidas');
    } finally {
      setLoading(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaToken) return;
    setError('');

    try {
      setLoading(true);
      finishLogin(await loginMfaRequest(mfaToken, mfaCode.trim()));
    } catch (err) {
      const message = getNetworkErrorMessage(err) ?? apiErrorMessage(err) ?? 'Código incorrecto';
      setError(message);
      if (/expir|Demasiados/i.test(message)) {
        setMfaToken(null);
        setPassword('');
      }
    } finally {
      setLoading(false);
    }
  };

  const cancelMfa = () => {
    setMfaToken(null);
    setMfaCode('');
    setPassword('');
    setError('');
  };

  return (
    <PublicShell current="login">
      <div className="login-shell">
        <div className="login-hero">
          <p className="kicker">{APP_TAGLINE}</p>
          <h1>{APP_NAME}</h1>
          <p>Tus clases, tu avance y tu escuela, en una sola cuenta.</p>
          <div className="login-badges">
            <span className="badge">Lista</span>
            <span className="badge">Asistencia</span>
            <span className="badge">Examen</span>
            <span className="badge">Caja</span>
          </div>
        </div>

        <div className="login-card">
          {mfaToken ? (
            <>
              <h2 className="login-title">Verificación en dos pasos</h2>
              <p className="login-subtitle">
                Escribe el código de 6 dígitos de tu app de autenticación, o uno de tus códigos de
                recuperación.
              </p>
              <form className="form" onSubmit={handleMfaSubmit} noValidate>
                <div className="field">
                  <label className="label" htmlFor="login-mfa">
                    Código
                  </label>
                  <input
                    id="login-mfa"
                    className="input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="123456"
                    value={mfaCode}
                    onChange={e => setMfaCode(e.target.value)}
                    maxLength={20}
                    autoFocus
                    required
                  />
                </div>

                {error && (
                  <div className="error" role="alert">
                    {error}
                  </div>
                )}

                <button className="btn" type="submit" disabled={loading || mfaCode.trim().length < 6}>
                  {loading ? 'Verificando…' : 'Verificar'}
                </button>
                <button className="login-forgot" type="button" onClick={cancelMfa}>
                  Volver
                </button>
              </form>
            </>
          ) : (
          <>
          <h2 className="login-title">Entrar</h2>
          <p className="login-subtitle">Usa el correo con el que te inscribió tu escuela.</p>

          <form className="form" onSubmit={handleSubmit} noValidate>
            {routeState.notice ? (
              <p className="login-notice" role="status">
                {routeState.notice}
              </p>
            ) : null}
            <div className="field">
              <label className="label" htmlFor="login-email">
                Email
              </label>
              <input
                id="login-email"
                className="input"
                type="email"
                placeholder="tu@correo.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
                autoComplete="email"
                required
              />
            </div>

            <div className="field">
              <label className="label" htmlFor="login-password">
                Contraseña
              </label>
              <input
                id="login-password"
                className="input"
                type="password"
                placeholder="Contraseña"
                value={password}
                onChange={e => setPassword(e.target.value)}
                autoComplete="current-password"
                required
                minLength={6}
              />
            </div>
            <Link className="login-forgot" to="/recuperar">
              ¿Olvidaste tu contraseña?
            </Link>

            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}

            <button className="btn" type="submit" disabled={loading}>
              {loading ? 'Entrando…' : 'Entrar'}
            </button>

            <p className="login-installHint">
              En el teléfono, después de entrar te mostramos cómo dejar {APP_NAME} en el ícono.{' '}
              <Link to="/instalar">Ver el instructivo</Link>
            </p>

            <div className="login-installHint">
              ¿Todavía no tienes cuenta?{' '}
              <DemoButton className="login-demoLink" label="Explorar una escuela de ejemplo" />
            </div>

            <div className="footer">
              <Link to="/">Conocer {APP_NAME}</Link>
              {' · '}
              <Link to="/planes">Ver planes</Link>
              {' · '}
              <Link to="/privacy">Privacidad</Link>
              {' · '}
              <Link to="/terminos">Términos</Link>
            </div>
          </form>
          </>
          )}
        </div>
      </div>
    </PublicShell>
  );
}
