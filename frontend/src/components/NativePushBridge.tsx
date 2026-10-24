import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { isNativeApp } from '../platform/native'

export default function NativePushBridge() {
  const navigate = useNavigate()

  useEffect(() => {
    if (!isNativeApp()) return
    let mounted = true
    let remove: (() => void) | undefined
    void import('@capacitor/push-notifications')
      .then(async ({ PushNotifications }) => {
        const handle = await PushNotifications.addListener(
          'pushNotificationActionPerformed',
          event => {
            const url = event.notification?.data?.url
            if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//') || url.includes('\\')) return
            const target = new URL(url, window.location.origin)
            if (target.origin === window.location.origin) navigate(target.pathname + target.search + target.hash)
          },
        )
        if (!mounted) { void handle.remove().catch(() => undefined); return }
        remove = () => { void handle.remove().catch(() => undefined) }
      })
      .catch(() => undefined)
    return () => { mounted = false; remove?.() }
  }, [navigate])

  return null
}
