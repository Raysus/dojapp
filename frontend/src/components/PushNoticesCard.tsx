import { useEffect, useState } from 'react'
import { getNetworkErrorMessage } from '../hooks/useNetworkStatus'
import { getPlatform, isNativeApp } from '../platform/native'
import { currentPushAvailability, urlBase64ToBytes } from '../platform/pushClient'
import {
  clearPushDevices,
  getPushState,
  savePushDevice,
  savePushPreferences,
  type PushState,
} from '../services/push.service'

const DEFAULTS: PushState = {
  configured: true,
  publicKey: null,
  classOn: true,
  examOn: true,
  feeOn: true,
  consentOn: false,
  reminderDays: 1,
  subscribed: false,
}

function bufferKey(key: ArrayBuffer | null) {
  if (!key) return ''
  const bytes = new Uint8Array(key)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

export default function PushNoticesCard({ role }: { role: string }) {
  const [state, setState] = useState<PushState>(DEFAULTS)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const availability = currentPushAvailability()
  const staff = role === 'PROFESSOR' || role === 'ADMIN'

  useEffect(() => {
    let mounted = true
    void getPushState()
      .then(next => {
        if (mounted) setState(next)
      })
      .catch(() => {
        if (mounted) setMessage('No se pudieron cargar los avisos.')
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [])

  const saveFlags = async (next: Pick<PushState, 'classOn' | 'examOn' | 'feeOn'> & Partial<Pick<PushState, 'consentOn' | 'reminderDays'>>) => {
    const previous = state
    const preferences = { consentOn: state.consentOn ?? false, reminderDays: state.reminderDays ?? 1, ...next }
    setState(current => ({ ...current, ...preferences }))
    setBusy(true)
    setMessage(null)
    try {
      setState(await savePushPreferences(preferences))
    } catch (err) {
      setState(previous)
      setMessage(getNetworkErrorMessage(err) ?? 'No se pudieron guardar los avisos.')
    } finally {
      setBusy(false)
    }
  }

  const activate = async () => {
    setBusy(true)
    setMessage(null)
    try {
      if (isNativeApp()) {
        try {
          const { registerNativePush } = await import('../platform/nativePush')
          const token = await registerNativePush()
          await savePushDevice({
            endpoint: token,
            p256dh: '-',
            auth: '-',
            kind: 'fcm',
          })
          setState(await getPushState())
          setMessage('Avisos activados en la app.')
        } catch (err) {
          setMessage(err instanceof Error ? err.message : 'No se pudieron activar los avisos.')
        }
        return
      }
      if (!state.configured || !state.publicKey) {
        setMessage('Los avisos todavía no están activos en el servidor.')
        return
      }
      if (availability === 'ios-browser') {
        setMessage('En el iPhone, abre Dojirapp desde el ícono de inicio y actívalos ahí.')
        return
      }
      if (availability === 'missing') {
        setMessage(
          'Este navegador no recibe avisos. En Android, usa Chrome y agrégala a inicio.',
        )
        return
      }
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        setMessage('El teléfono bloqueó los avisos. Actívalos en los ajustes.')
        return
      }
      const registration = await navigator.serviceWorker.register('/sw.js')
      await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToBytes(state.publicKey) as BufferSource,
      })
      await savePushDevice({
        endpoint: subscription.endpoint,
        p256dh: bufferKey(subscription.getKey('p256dh')),
        auth: bufferKey(subscription.getKey('auth')),
      })
      setState(await getPushState())
      setMessage('Avisos activados.')
    } catch (err) {
      setMessage(getNetworkErrorMessage(err) ?? 'No se pudieron activar los avisos.')
    } finally {
      setBusy(false)
    }
  }

  const deactivate = async () => {
    setBusy(true)
    setMessage(null)
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      const subscription = await registration?.pushManager.getSubscription()
      await subscription?.unsubscribe()
      await clearPushDevices()
      setState(await getPushState())
      setMessage('Avisos desactivados en este teléfono.')
    } catch (err) {
      setMessage(getNetworkErrorMessage(err) ?? 'No se pudieron desactivar los avisos.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card stack">
      <h2 style={{ margin: 0 }}>Avisos</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Clases, recuperaciones, exámenes, informes y mensualidades pueden avisarte aunque la app esté cerrada.
      </p>
      {loading ? <p className="muted">Cargando…</p> : null}
      <label className="pushToggle">
        <input
          type="checkbox"
          checked={state.classOn}
          disabled={loading || busy}
          onChange={event =>
            void saveFlags({ classOn: event.target.checked, examOn: state.examOn, feeOn: state.feeOn })
          }
        />
        <span>
          <strong>Clases y recuperaciones</strong>
          <span className="muted">Recordatorios de clase y cambios de estado de tus recuperaciones.</span>
        </span>
      </label>
      <label className="pushToggle">
        <input
          type="checkbox"
          checked={state.examOn}
          disabled={loading || busy}
          onChange={event =>
            void saveFlags({ classOn: state.classOn, examOn: event.target.checked, feeOn: state.feeOn })
          }
        />
        <span>
          <strong>Exámenes e informes</strong>
          <span className="muted">Cuando te llamen a examen o el profesor publique un informe.</span>
        </span>
      </label>
      <label className="pushToggle">
        <input
          type="checkbox"
          checked={state.feeOn}
          disabled={loading || busy}
          onChange={event =>
            void saveFlags({
              classOn: state.classOn,
              examOn: state.examOn,
              feeOn: event.target.checked,
            })
          }
        />
        <span>
          <strong>{staff ? 'Cobros' : 'Mensualidad'}</strong>
          <span className="muted">
            {staff
              ? 'Si un cobro o las mensualidades vencen hoy o mañana.'
              : 'El día antes, el día del pago y si queda pendiente.'}
          </span>
        </span>
      </label>
      <label className="pushToggle"><input type="checkbox" checked={state.consentOn ?? false} disabled={loading || busy} onChange={event => void saveFlags({ classOn: state.classOn, examOn: state.examOn, feeOn: state.feeOn, consentOn: event.target.checked })} /><span><strong>Autorizaciones pendientes</strong><span className="muted">Revisiones de participación y lesiones. No se insiste si ya las rechazaste. El uso de imagen siempre es opcional.</span></span></label>
      <label className="fieldLabel">Separación mínima entre recordatorios del mismo pago o autorización<select className="input" disabled={loading || busy} value={state.reminderDays ?? 1} onChange={event => void saveFlags({ classOn: state.classOn, examOn: state.examOn, feeOn: state.feeOn, reminderDays: Number(event.target.value) })}><option value={1}>Un día</option><option value={3}>Tres días</option><option value={7}>Una semana</option></select><span className="muted">Los avisos conservan sus horarios habituales. Esta opción reduce repeticiones; no agrega avisos diarios ni retrasa convocatorias, informes o cambios de recuperación.</span></label>
      {message ? <p role="status">{message}</p> : null}
      {isNativeApp() && state.fcm === false ? (
        <p>
          {getPlatform() === 'ios'
            ? 'El iPhone quedó listo, pero los avisos de la app firmada salen cuando esté la cuenta de Apple. Desde el ícono de Safari sí llegan.'
            : 'El teléfono quedó registrado. Los avisos de esta app salen cuando esté la cuenta de Firebase. Desde Chrome, en la pantalla de inicio, sí llegan.'}
        </p>
      ) : null}
      <button
        className="button"
        type="button"
        disabled={loading || busy}
        onClick={() => void (state.subscribed ? deactivate() : activate())}
      >
        {busy ? 'Guardando…' : state.subscribed ? 'Desactivar avisos' : 'Activar avisos'}
      </button>
    </section>
  )
}
