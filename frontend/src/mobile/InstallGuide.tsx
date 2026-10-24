import { useEffect, useState } from 'react'
import { APP_NAME } from '../brand'
import {
  detectPhonePlatform,
  stepsFor,
  type InstallChannel,
} from '../platform/installGuide'
import { isNativeApp } from '../platform/native'
import {
  apkIsDownloadable,
  parseMobileRelease,
  releaseManifestUrl,
  resolveApkUrl,
} from '../platform/mobileRelease'
import '../styles/install.css'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function usePublishedApk() {
  const [href, setHref] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const manifestUrl = releaseManifestUrl(isNativeApp(), window.location.href)

    void (async () => {
      try {
        const response = await fetch(manifestUrl, { cache: 'no-store' })
        if (!response.ok) return
        const release = parseMobileRelease(await response.json())
        if (!release) return
        const apkUrl = resolveApkUrl(release, response.url || manifestUrl)
        const ready = await apkIsDownloadable(apkUrl)
        if (!cancelled && ready) setHref(apkUrl)
      } catch {
        // The guide still works with the home-screen steps.
      }
    })()

    return () => {
      cancelled = true
    }
  }, [])

  return href
}

function usePwaPrompt() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null)

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault()
      setPromptEvent(event as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  const install = async () => {
    if (!promptEvent) return
    await promptEvent.prompt()
    setPromptEvent(null)
  }

  return { available: !!promptEvent, install }
}

export function InstallGuidePanel({
  onDismiss,
  channel,
}: {
  onDismiss?: () => void
  channel?: InstallChannel
}) {
  const detected = detectPhonePlatform(
    navigator.userAgent,
    navigator.maxTouchPoints,
    navigator.platform,
  )
  const [picked, setPicked] = useState<InstallChannel>(
    channel ?? (detected === 'ios' ? 'ios' : 'android'),
  )
  const active = channel ?? picked
  const apkHref = usePublishedApk()
  const pwa = usePwaPrompt()
  const steps = stepsFor(active, active === 'android' && !!apkHref)
  const showChooser = !channel && detected === 'desktop'

  return (
    <section className="installGuide">
      <header className="installGuide-hero">
        <p className="installGuide-kicker">En el teléfono</p>
        <h2 id="install-guide-title">Dojirapp en tu teléfono</h2>
        <p>
          Instala {APP_NAME} para acceder a tus clases, asistencia y material con tu cuenta habitual.
        </p>
      </header>

      {showChooser ? (
        <div className="installGuide-switch" role="tablist" aria-label="Teléfono">
          <button
            type="button"
            role="tab"
            aria-selected={active === 'android'}
            className={active === 'android' ? 'active' : ''}
            onClick={() => setPicked('android')}
          >
            Android
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={active === 'ios'}
            className={active === 'ios' ? 'active' : ''}
            onClick={() => setPicked('ios')}
          >
            iPhone
          </button>
        </div>
      ) : null}

      {detected === 'desktop' ? (
        <p className="installGuide-note">
          Haz estos pasos en el teléfono. En el computador sigues entrando por el navegador.
        </p>
      ) : null}

      <ol className="installGuide-steps">
        {steps.map((step, index) => (
          <li key={step.title}>
            <span aria-hidden="true">{index + 1}</span>
            <div>
              <strong>{step.title}</strong>
              <p>{step.detail}</p>
            </div>
          </li>
        ))}
      </ol>

      <p className="installGuide-note">
        Las mejoras de las pantallas se cargan automáticamente. Si necesitas instalar una nueva versión para
        Android, recibirás un aviso al abrir la app. Activa las notificaciones de clases, exámenes y mensualidades en Cuenta.
      </p>

      <div className="installGuide-actions">
        {active === 'android' && pwa.available ? (
          <button className="button" type="button" onClick={() => void pwa.install()}>
            Instalar {APP_NAME}
          </button>
        ) : null}
        {active === 'android' && apkHref ? (
          <a className="button" href={apkHref}>
            Descargar para Android
          </a>
        ) : null}
        {onDismiss ? (
          <button className="button secondary" type="button" onClick={onDismiss}>
            Ahora no
          </button>
        ) : null}
      </div>
    </section>
  )
}
