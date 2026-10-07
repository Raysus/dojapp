import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { verifyEmailRequest } from '../services/auth.service';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { apiErrorMessage } from '../utils/apiError';
import PublicShell from '../components/PublicShell';
import LoadingCard from '../components/ui/LoadingCard';
import '../styles/login.css';

export default function VerifyEmailPage() {
  useDocumentTitle();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [result, setResult] = useState<{ ok: true; email: string } | { ok: false; message: string } | null>(
    token ? null : { ok: false, message: 'Falta el enlace. Ábrelo desde el correo que te enviamos.' },
  );

  useEffect(() => {
    if (!token) return;
    let mounted = true;
    verifyEmailRequest(token)
      .then(res => mounted && setResult({ ok: true, email: res.email }))
      .catch(
        err =>
          mounted &&
          setResult({
            ok: false,
            message:
              apiErrorMessage(err) ?? getNetworkErrorMessage(err) ?? 'El enlace no es válido o ya venció.',
          }),
      );
    return () => {
      mounted = false;
    };
  }, [token]);

  if (!result) return <LoadingCard message="Confirmando tu correo…" />;

  return (
    <PublicShell current="login">
      <div className="login-shell login-shell--single">
        <div className="login-card">
          <div className="form">
            {result.ok ? (
              <>
                <h1 className="login-title">Correo confirmado</h1>
                <p className="login-subtitle">
                  <strong>{result.email}</strong> ya está confirmado. Tu escuela puede invitar a su equipo, alumnos y
                  apoderados.
                </p>
                <Link className="btn" to="/" style={{ textAlign: 'center', textDecoration: 'none' }}>
                  Ir a mi escuela
                </Link>
              </>
            ) : (
              <>
                <h1 className="login-title">Enlace no válido</h1>
                <p className="error" role="alert">
                  {result.message}
                </p>
                <p className="login-subtitle">Entra a tu cuenta y pide un enlace nuevo desde el aviso de tu panel.</p>
                <Link className="btn" to="/login" style={{ textAlign: 'center', textDecoration: 'none' }}>
                  Entrar
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
