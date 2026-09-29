import { isNativeApp } from './native'

const ENABLED = 'dojirapp.biometric.enabled'
const UNLOCKED = 'dojirapp.biometric.unlocked'

export function isBiometricLockEnabled() {
  return localStorage.getItem(ENABLED) === '1'
}

export function setBiometricLockEnabled(on: boolean) {
  if (on) localStorage.setItem(ENABLED, '1')
  else localStorage.removeItem(ENABLED)
}

export function isSessionUnlocked() {
  return sessionStorage.getItem(UNLOCKED) === '1'
}

export function markSessionUnlocked() {
  sessionStorage.setItem(UNLOCKED, '1')
}

export function clearSessionUnlock() {
  sessionStorage.removeItem(UNLOCKED)
}

export async function biometricAvailable() {
  if (!isNativeApp()) return false
  try {
    const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth')
    const result = await BiometricAuth.checkBiometry()
    return result.isAvailable
  } catch {
    return false
  }
}

export async function confirmBiometric() {
  const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth')
  await BiometricAuth.authenticate({
    reason: 'Abre Dojirapp sin escribir la contraseña delante de la clase.',
    cancelTitle: 'Cancelar',
    allowDeviceCredential: true,
    iosFallbackTitle: 'Usar el código del teléfono',
    androidTitle: 'Dojirapp',
    androidSubtitle: 'Confirma que eres tú',
  })
}
