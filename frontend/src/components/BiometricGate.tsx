import { useEffect, useRef, useState } from 'react'
import { isNativeApp } from '../platform/native'
import {
  clearSessionUnlock,
  confirmBiometric,
  isBiometricLockEnabled,
  isSessionUnlocked,
  markSessionUnlocked,
} from '../platform/biometricLock'

export default function BiometricGate({ children }: { children: React.ReactNode }) {
  const [locked, setLocked] = useState(false)
  const authenticating = useRef(false)

  useEffect(() => {
    if (!isNativeApp()) return
    if (isBiometricLockEnabled() && !isSessionUnlocked()) setLocked(true)

    let remove: (() => void) | undefined
    void import('@capacitor/app')
      .then(async ({ App }) => {
        const handle = await App.addListener('appStateChange', ({ isActive }) => {
          if (!isBiometricLockEnabled()) return
          if (!isActive) {
            if (authenticating.current) return
            clearSessionUnlock()
            return
          }
          if (!isSessionUnlocked()) setLocked(true)
        })
        remove = () => {
          void handle.remove()
        }
      })
      .catch(() => undefined)

    return () => remove?.()
  }, [])

  const unlock = async () => {
    authenticating.current = true
    try {
      await confirmBiometric()
      markSessionUnlocked()
      setLocked(false)
    } catch {
      setLocked(true)
    } finally {
      authenticating.current = false
    }
  }

  if (!isNativeApp() || !locked) return children

  return (
    <div className="biometricLock">
      <div className="stack">
        <h1>Dojirapp</h1>
        <p>Confirma con la huella o el rostro para abrir tu sesión.</p>
        <button className="button" type="button" onClick={() => void unlock()}>
          Desbloquear
        </button>
      </div>
    </div>
  )
}
