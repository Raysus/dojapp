import { getPlatform, isNativeApp } from './native'
import type { PluginListenerHandle } from '@capacitor/core'

export async function registerNativePush(): Promise<string> {
  if (!isNativeApp()) {
    throw new Error('Los avisos de la app solo se activan en la instalación del teléfono.')
  }
  const { PushNotifications } = await import('@capacitor/push-notifications')
  const permission = await PushNotifications.requestPermissions()
  if (permission.receive !== 'granted') {
    throw new Error('El teléfono bloqueó los avisos. Actívalos en los ajustes.')
  }

  return new Promise((resolve, reject) => {
    let settled = false
    const listeners: PluginListenerHandle[] = []
    const track = (handle: PluginListenerHandle) => {
      if (settled) void handle.remove().catch(() => undefined)
      else listeners.push(handle)
      return !settled
    }
    const finish = (error?: Error, token?: string) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      for (const handle of listeners.splice(0)) void handle.remove().catch(() => undefined)
      if (error || !token) reject(error ?? new Error(missingAccount()))
      else resolve(token)
    }
    const timer = window.setTimeout(() => finish(new Error(missingAccount())), 8000)
    void (async () => {
      if (!track(await PushNotifications.addListener('registration', event => finish(undefined, event.value)))) return
      if (!track(await PushNotifications.addListener('registrationError', () => finish(new Error(missingAccount()))))) return
      await PushNotifications.register()
    })().catch(() => finish(new Error(missingAccount())))
  })
}

function missingAccount() {
  if (getPlatform() === 'ios') {
    return 'En iPhone, los avisos de la app firmada necesitan la cuenta de Apple. Mientras tanto, agrégala desde Safari, en la pantalla de inicio.'
  }
  return 'Esta instalación todavía no tiene la cuenta de avisos de Android. Mientras tanto, agrégala desde Chrome, en la pantalla de inicio.'
}
