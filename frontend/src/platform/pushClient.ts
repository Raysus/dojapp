import { detectPhonePlatform } from './installGuide'
import { isPhoneShell } from './native'

export type PushAvailability = 'ready' | 'ios-browser' | 'missing'

export function pushAvailability(input: {
  hasPush: boolean
  ios: boolean
  standalone: boolean
}): PushAvailability {
  if (input.ios && !input.standalone) return 'ios-browser'
  if (!input.hasPush) return 'missing'
  return 'ready'
}

export function currentPushAvailability(): PushAvailability {
  if (typeof window === 'undefined') return 'missing'
  const ios = detectPhonePlatform(navigator.userAgent, navigator.maxTouchPoints, navigator.platform) === 'ios'
  const standalone = isPhoneShell()
  const hasPush = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  return pushAvailability({ hasPush, ios, standalone })
}

export function urlBase64ToBytes(value: string): Uint8Array {
  const padded = `${value}${'='.repeat((4 - (value.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i)
  return bytes
}
