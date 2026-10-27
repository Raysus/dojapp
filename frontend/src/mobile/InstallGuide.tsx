import { useEffect, useState } from 'react'
import { APP_NAME } from '../brand'
import { detectPhonePlatform, stepsFor, type InstallChannel } from '../platform/installGuide'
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
  const detected = detectPhonePlatform(navigator.userAgent, navigator.maxTouchPoints, navigator.platform)
  const [picked, setPicked] = useState<InstallChannel>(channel ?? (detected === 'ios' ? 'ios' : 'android'))
  const active = channel ?? picked
  const apkHref = usePublishedApk()
  const pwa = usePwaPrompt()
  const steps = stepsFor(active, false)
  const showChooser = !channel && detected === 'desktop'

  return (
    <section className="installGuide">
      <header className="installGuide-hero">
        <p className="installGuide-kicker">En el teléfono</p>
        <h2 id="install-guide-title">Dojirapp en tu teléfono</h2>
        <p>Instala {APP_NAME} para acceder a tus clases, asistencia y material con tu cuenta habitual.</p>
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
        La app web permite entrar desde el ícono sin descargar una APK. Las mejoras de las pantallas se cargan
        automáticamente. Puedes configurar los avisos en Cuenta; su disponibilidad depende del navegador y sus
        permisos.
      </p>

      {active === 'android' ? (
        <p className="installGuide-note">
          Si Play Protect marca una app como dañina o Samsung bloquea el archivo, usa la app web y comunica el
          texto del aviso a soporte. Mantén activadas las protecciones del teléfono.
        </p>
      ) : null}

      {active === 'android' && apkHref ? (
        <details className="installGuide-apk">
          <summary>Instalación alternativa mediante APK</summary>
          <p>
            La edición Android 1.0.1 se distribuyó como versión de pruebas. Para uso habitual recomendamos la
            app web mientras se prepara la distribución de producción.
          </p>
          <ol className="installGuide-steps">
            {stepsFor('android', true).map((step, index) => (
              <li key={step.title}>
                <span aria-hidden="true">{index + 1}</span>
                <div>
                  <strong>{step.title}</strong>
                  <p>{step.detail}</p>
                </div>
              </li>
            ))}
          </ol>
          <a className="button secondary" href={apkHref}>
            Descargar APK de Android
          </a>
        </details>
      ) : null}

      <div className="installGuide-actions">
        {active === 'android' && pwa.available ? (
          <button className="button" type="button" onClick={() => void pwa.install()}>
            Instalar app web
          </button>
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
