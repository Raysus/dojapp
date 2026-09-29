import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { isNativeApp } from '../platform/native'

export default function NativePushBridge() {
  const navigate = useNavigate()

  useEffect(() => {
    if (!isNativeApp()) return
    let remove: (() => void) | undefined
    void import('@capacitor/push-notifications')
      .then(async ({ PushNotifications }) => {
        const handle = await PushNotifications.addListener(
          'pushNotificationActionPerformed',
          event => {
            const url = event.notification?.data?.url
            if (typeof url === 'string' && url.startsWith('/')) navigate(url)
          },
        )
        remove = () => {
          void handle.remove()
        }
      })
      .catch(() => undefined)
    return () => remove?.()
  }, [navigate])

  return null
}
