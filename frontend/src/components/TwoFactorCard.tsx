import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus';
import { apiErrorMessage } from '../utils/apiError';
import {
  disableMfa,
  enableMfa,
  getMfaStatus,
  regenerateRecoveryCodes,
  startMfaSetup,
  type MfaSetup,
  type MfaStatus,
} from '../services/mfa.service';

function errorText(err: unknown, fallback: string) {
  return getNetworkErrorMessage(err) ?? apiErrorMessage(err) ?? fallback;
}

function downloadCodes(codes: string[]) {
  const text = `Códigos de recuperación de Dojirapp\nCada código sirve una sola vez.\n\n${codes.join('\n')}\n`;
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'dojirapp-codigos-recuperacion.txt';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function TwoFactorCard() {
  const { user, login } = useAuth();
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [mode, setMode] = useState<'idle' | 'disable' | 'regenerate'>('idle');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    getMfaStatus()
      .then(s => mounted && setStatus(s))
      .catch(err => mounted && setError(errorText(err, 'No se pudo cargar la verificación en dos pasos.')));
    return () => {
      mounted = false;
    };
  }, []);

  const reset = () => {
    setCode('');
    setPassword('');
    setError(null);
  };

  const onStart = async () => {
    reset();
    setMessage(null);
    setBusy(true);
    try {
      setSetup(await startMfaSetup());
    } catch (err) {
      setError(errorText(err, 'No se pudo iniciar la configuración.'));
    } finally {
      setBusy(false);
    }
  };

  const onEnable = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { recoveryCodes: codes, ...tokens } = await enableMfa(code.trim());
      login(tokens);
      setRecoveryCodes(codes);
      setSetup(null);
      setCode('');
      setStatus({ enabled: true, enabledAt: new Date().toISOString(), recoveryCodesLeft: codes.length });
      setMessage('Verificación en dos pasos activada. Se cerraron tus otras sesiones.');
    } catch (err) {
      setError(errorText(err, 'No se pudo activar.'));
    } finally {
      setBusy(false);
    }
  };

  const onDisable = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await disableMfa(password, code.trim());
      setStatus({ enabled: false, enabledAt: null, recoveryCodesLeft: 0 });
      setRecoveryCodes(null);
      setMode('idle');
      reset();
      setMessage('Verificación en dos pasos desactivada.');
    } catch (err) {
      setError(errorText(err, 'No se pudo desactivar.'));
    } finally {
      setBusy(false);
    }
  };

  const onRegenerate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { recoveryCodes: codes } = await regenerateRecoveryCodes(code.trim());
      setRecoveryCodes(codes);
      setStatus(s => (s ? { ...s, recoveryCodesLeft: codes.length } : s));
      setMode('idle');
      reset();
      setMessage('Nuevos códigos generados. Los anteriores ya no sirven.');
    } catch (err) {
      setError(errorText(err, 'No se pudieron generar códigos nuevos.'));
    } finally {
      setBusy(false);
    }
  };

  const codeInput = (
    <label className="fieldLabel">
      Código de la app (o de recuperación)
      <input
        className="input"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="123456"
        value={code}
        onChange={e => setCode(e.target.value)}
        maxLength={20}
        required
      />
    </label>
  );

  const recommended = user?.role === 'ADMIN' || user?.role === 'PROFESSOR';

  return (
    <section className="card stack">
      <h2 style={{ margin: 0 }}>Verificación en dos pasos</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Además de la contraseña, al entrar se pide un código de una app como Google Authenticator,
        Microsoft Authenticator o 1Password.
        {recommended ? ' Recomendada para cuentas que administran una escuela.' : ''}
      </p>

      {error ? <div className="alert error">{error}</div> : null}
      {message ? <div className="alert success">{message}</div> : null}

      {recoveryCodes ? (
        <div className="stack">
          <strong>Guarda estos códigos de recuperación</strong>
          <p className="muted" style={{ margin: 0 }}>
            Si pierdes el teléfono, cada código te deja entrar una vez. No se volverán a mostrar.
          </p>
          <pre className="codeBlock" style={{ columns: 2, margin: 0 }}>
            {recoveryCodes.join('\n')}
          </pre>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button className="button secondary" type="button" onClick={() => downloadCodes(recoveryCodes)}>
              Descargar
            </button>
            <button
              className="button secondary"
              type="button"
              onClick={() => void navigator.clipboard?.writeText(recoveryCodes.join('\n'))}
            >
              Copiar
            </button>
            <button className="button" type="button" onClick={() => setRecoveryCodes(null)}>
              Ya los guardé
            </button>
          </div>
        </div>
      ) : null}

      {!status ? null : status.enabled ? (
        <>
          <p style={{ margin: 0 }}>
            <strong>Activa.</strong> Te quedan {status.recoveryCodesLeft} códigos de recuperación.
          </p>
          {mode === 'idle' ? (
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button
                className="button secondary"
                type="button"
                onClick={() => {
                  reset();
                  setMessage(null);
                  setMode('regenerate');
                }}
              >
                Nuevos códigos de recuperación
              </button>
              <button
                className="button secondary"
                type="button"
                onClick={() => {
                  reset();
                  setMessage(null);
                  setMode('disable');
                }}
              >
                Desactivar
              </button>
            </div>
          ) : (
            <form
              className="form"
              onSubmit={e => void (mode === 'disable' ? onDisable(e) : onRegenerate(e))}
            >
              <div className="formGrid">
                {mode === 'disable' ? (
                  <label className="fieldLabel">
                    Contraseña
                    <input
                      className="input"
                      type="password"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                    />
                  </label>
                ) : null}
                {codeInput}
              </div>
              <div className="row" style={{ gap: 8, marginTop: 14 }}>
                <button className="button" type="submit" disabled={busy}>
                  {busy ? 'Confirmando…' : mode === 'disable' ? 'Desactivar' : 'Generar códigos'}
                </button>
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => {
                    reset();
                    setMode('idle');
                  }}
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </>
      ) : setup ? (
        <form className="form stack" onSubmit={e => void onEnable(e)}>
          <p style={{ margin: 0 }}>
            1. Escanea el código con tu app de autenticación. En el teléfono, también puedes tocar
            el enlace o copiar la clave.
          </p>
          <img
            src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(setup.qrSvg)}`}
            alt="Código QR para la app de autenticación"
            width={200}
            height={200}
            style={{ background: '#fff', padding: 8, borderRadius: 8 }}
          />
          <p className="muted" style={{ margin: 0, wordBreak: 'break-all' }}>
            Clave: <code>{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</code> ·{' '}
            <a href={setup.otpauthUrl}>Abrir en la app</a>
          </p>
          <p style={{ margin: 0 }}>2. Escribe el código de 6 dígitos que muestra la app.</p>
          {codeInput}
          <div className="row" style={{ gap: 8 }}>
            <button className="button" type="submit" disabled={busy || code.trim().length < 6}>
              {busy ? 'Activando…' : 'Activar'}
            </button>
            <button
              className="button secondary"
              type="button"
              onClick={() => {
                reset();
                setSetup(null);
              }}
            >
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <div>
          <button className="button" type="button" disabled={busy} onClick={() => void onStart()}>
            {busy ? 'Preparando…' : 'Activar verificación en dos pasos'}
          </button>
        </div>
      )}
    </section>
  );
}
