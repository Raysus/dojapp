import { useEffect, useState } from 'react'
import { isNativeApp } from '../platform/native'
import {
  biometricAvailable,
  clearSessionUnlock,
  confirmBiometric,
  isBiometricLockEnabled,
  markSessionUnlocked,
  setBiometricLockEnabled,
} from '../platform/biometricLock'

export default function BiometricLockCard() {
  const native = isNativeApp()
  const [enabled, setEnabled] = useState(isBiometricLockEnabled)
  const [available, setAvailable] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!native) return
    void biometricAvailable().then(setAvailable)
  }, [native])

  const toggle = async () => {
    setMessage(null)
    if (enabled) {
      setBiometricLockEnabled(false)
      clearSessionUnlock()
      setEnabled(false)
      setMessage('La huella quedó desactivada.')
      return
    }
    try {
      await confirmBiometric()
      setBiometricLockEnabled(true)
      markSessionUnlocked()
      setEnabled(true)
      setMessage('Bloqueo activado. Al volver a abrir la app deberás verificar tu identidad con huella o reconocimiento facial.')
    } catch {
      setMessage('No se pudo confirmar. La sesión sigue con la contraseña.')
    }
  }

  return (
    <section className="card stack">
      <h2 style={{ margin: 0 }}>Huella o rostro</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Abre la misma sesión sin escribir la contraseña delante de la clase.
      </p>
      {native ? (
        available ? (
          <button className="button secondary" type="button" onClick={() => void toggle()}>
            {enabled ? 'Desactivar huella' : 'Activar huella'}
          </button>
        ) : (
          <p>Este teléfono no tiene huella ni rostro disponibles.</p>
        )
      ) : (
        <p>Se activa en la app instalada. En el navegador no está disponible.</p>
      )}
      {message ? <p>{message}</p> : null}
    </section>
  )
}
