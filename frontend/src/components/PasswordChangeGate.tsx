import { useSelectionReset } from '../hooks/useSelectionReset';
import { useEffect, useState, type FormEvent } from 'react'
import axios from 'axios'
import { useAuth } from '../auth/AuthContext'
import { changeMyPassword, getMyProfile } from '../services/users.service'
import { MIN_PASSWORD_LENGTH } from '../utils/password'

/**
 * Accounts whose password was set by someone else (teacher or admin) must pick their own
 * before using the app.
 */
export default function PasswordChangeGate({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const [needed, setNeeded] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const userId = user?.sub

  useSelectionReset([userId], () => {
    setNeeded(false);
    setCurrent('');
    setNext('');
    setConfirm('');
    setError('');
  });
  useEffect(() => {
    if (!userId) return
    let mounted = true
    void getMyProfile()
      .then(me => mounted && setNeeded(Boolean(me.mustChangePassword)))
      .catch(() => mounted && setNeeded(false))
    return () => {
      mounted = false
    }
  }, [userId])

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (next.length < MIN_PASSWORD_LENGTH) {
      setError(`Usa al menos ${MIN_PASSWORD_LENGTH} caracteres.`)
      return
    }
    if (next !== confirm) {
      setError('Las contraseñas nuevas no coinciden.')
      return
    }
    setSaving(true)
    try {
      await changeMyPassword({ currentPassword: current, newPassword: next })
      setNeeded(false)
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? (err.response?.data as { message?: string | string[] } | undefined)?.message
        : undefined
      setError(typeof msg === 'string' ? msg : 'No se pudo cambiar la contraseña.')
    } finally {
      setSaving(false)
    }
  }

  if (!userId || !needed) return <>{children}</>

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="password-change-title"
        className="gateOverlay gateOverlay--top"
      >
        <form className="card stack gateCard" onSubmit={e => void onSubmit(e)}>
          <h2 id="password-change-title" style={{ margin: 0 }}>
            Elige tu contraseña
          </h2>
          <p className="muted" style={{ marginTop: 0 }}>
            Entraste con una contraseña temporal. Cámbiala por una que solo tú conozcas para seguir.
          </p>
          <input type="email" value={user?.email ?? ''} autoComplete="username" readOnly hidden />
          <label className="fieldLabel">
            Contraseña temporal
            <input
              className="input"
              type="password"
              value={current}
              onChange={e => setCurrent(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          <label className="fieldLabel">
            Nueva contraseña (mín. {MIN_PASSWORD_LENGTH} caracteres)
            <input
              className="input"
              type="password"
              value={next}
              onChange={e => setNext(e.target.value)}
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              required
            />
          </label>
          <label className="fieldLabel">
            Repite la nueva contraseña
            <input
              className="input"
              type="password"
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              required
            />
          </label>
          {error ? (
            <div className="alert error" role="alert">
              {error}
            </div>
          ) : null}
          <button className="button" type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar y continuar'}
          </button>
        </form>
      </div>
      {children}
    </>
  )
}
