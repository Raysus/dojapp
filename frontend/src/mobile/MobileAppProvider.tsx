import { useSelectionReset } from '../hooks/useSelectionReset';
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { isDemoEmail } from '../platform/demo'
import { needsWebShellCache } from '../platform/offlineShell'
import { isNativeApp } from '../platform/native'
import {
  entryBundleFrom,
  isNewerShell,
  parseMobileRelease,
  releaseManifestUrl,
  resolveApkUrl,
  runningEntryBundle,
  type MobileRelease,
} from '../platform/mobileRelease'
import InstallGuide from './InstallGuideDialog'
import { MobileAppContext, type MobileAppValue, type ShellUpdate } from './mobileAppContext'
import '../styles/install.css'

const DISMISS_KEY = 'dojirapp.phoneInstall.dismissed'
const LATER_KEY = 'dojirapp.shellUpdate.later'
const WEB_RELOADED_KEY = 'dojirapp.webUpdate.reloaded'
const UP_TO_DATE = 'La aplicación está actualizada. Las mejoras de las pantallas se cargan automáticamente al abrirla.'

function isStandalone() {
  const nav = navigator as Navigator & { standalone?: boolean }
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
}

function isPhone() {
  return window.matchMedia('(pointer: coarse) and (max-width: 900px)').matches
}

async function readShell() {
  const { App } = await import('@capacitor/app')
  return App.getInfo()
}

async function loadRelease(): Promise<{ release: MobileRelease; manifestUrl: string } | null> {
  const manifestUrl = releaseManifestUrl(isNativeApp(), window.location.href)
  const response = await fetch(manifestUrl, { cache: 'no-store' })
  if (!response.ok) return null
  const release = parseMobileRelease(await response.json())
  if (!release) return null
  return { release, manifestUrl: response.url || manifestUrl }
}

async function webBundleChanged(): Promise<boolean> {
  const running = runningEntryBundle(document)
  if (!running) return false
  const response = await fetch(new URL('/', window.location.href).href, { cache: 'no-store' })
  if (!response.ok) return false
  const live = entryBundleFrom(await response.text())
  return Boolean(live && live !== running)
}

function takeReloadedMessage(): string | null {
  if (sessionStorage.getItem(WEB_RELOADED_KEY) !== '1') return null
  sessionStorage.removeItem(WEB_RELOADED_KEY)
  return 'Aplicación actualizada a la versión más reciente.'
}

export default function MobileAppProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const [guideOpen, setGuideOpen] = useState(false)
  const [suggestionDismissed, setSuggestionDismissed] = useState(() => localStorage.getItem(DISMISS_KEY) === '1')
  const [shellVersion, setShellVersion] = useState<string | null>(null)
  const [shellUpdate, setShellUpdate] = useState<ShellUpdate | null>(null)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [updateMessage, setUpdateMessage] = useState<string | null>(takeReloadedMessage)
  const [webUpdateReady, setWebUpdateReady] = useState(false)

  const checkForUpdate = useCallback(async (manual = false) => {
    if (!isNativeApp()) return
    if (manual) {
      setCheckingUpdate(true)
      setUpdateMessage(null)
    }
    try {
      const info = await readShell()
      setShellVersion(info.version)
      const loaded = await loadRelease()
      if (!loaded || !isNewerShell(info.build, loaded.release.versionCode)) {
        setShellUpdate(null)
        if (await webBundleChanged()) {
          if (manual) {
            sessionStorage.setItem(WEB_RELOADED_KEY, '1')
            window.location.reload()
          } else {
            setWebUpdateReady(true)
          }
          return
        }
        if (manual) {
          setUpdateMessage(loaded ? UP_TO_DATE : 'No pude revisar si hay una versión nueva.')
        }
        return
      }
      const later = sessionStorage.getItem(LATER_KEY)
      const update = {
        version: loaded.release.version,
        notes: loaded.release.notes,
        apkUrl: resolveApkUrl(loaded.release, loaded.manifestUrl),
        versionCode: loaded.release.versionCode,
      }
      if (!manual && later === String(update.versionCode)) {
        setShellUpdate(null)
        return
      }
      setShellUpdate(update)
    } catch {
      if (manual) setUpdateMessage('No pude revisar si hay una versión nueva.')
    } finally {
      if (manual) setCheckingUpdate(false)
    }
  }, [])

  useEffect(() => {
    if (!isNativeApp()) return
    void Promise.resolve().then(() => checkForUpdate())
    const onVisible = () => {
      if (document.visibilityState === 'visible') void checkForUpdate()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [checkForUpdate])

  useEffect(() => {
    if (!needsWebShellCache() || !('serviceWorker' in navigator) || !import.meta.env.PROD) return
    const mark = (worker: ServiceWorker | null) => {
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) {
          setWebUpdateReady(true)
        }
      })
    }
    void navigator.serviceWorker.register('/sw.js').then(registration => {
      mark(registration.installing)
      registration.addEventListener('updatefound', () => mark(registration.installing))
      void registration.update()
    })
  }, [])

  useSelectionReset([user?.sub], () => setGuideOpen(false))

  const applyWebUpdate = useCallback(() => {
    const waiting = navigator.serviceWorker?.controller
    navigator.serviceWorker?.getRegistration().then(registration => {
      registration?.waiting?.postMessage('SKIP_WAITING')
    })
    if (waiting) {
      navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), {
        once: true,
      })
    } else {
      window.location.reload()
    }
  }, [])

  const dismissSuggestion = useCallback(() => {
    localStorage.setItem(DISMISS_KEY, '1')
    setSuggestionDismissed(true)
  }, [])
  const suggest = Boolean(user && !isDemoEmail(user.email) && !isNativeApp() && !isStandalone() && isPhone() &&
    !suggestionDismissed && /^\/(?:dojos|professor\/dojos|student|familia)(?:\/|$)/.test(pathname))
  const value = useMemo<MobileAppValue>(
    () => ({
      openInstallGuide: () => setGuideOpen(true),
      installSuggested: suggest,
      dismissInstallSuggestion: dismissSuggestion,
      shellVersion,
      shellUpdate,
      checkingUpdate,
      updateMessage,
      checkForUpdate,
      dismissShellUpdate: () => {
        if (shellUpdate) sessionStorage.setItem(LATER_KEY, String(shellUpdate.versionCode))
        setShellUpdate(null)
      },
      webUpdateReady,
      applyWebUpdate,
    }),
    [
      shellVersion,
      shellUpdate,
      checkingUpdate,
      updateMessage,
      checkForUpdate,
      webUpdateReady,
      applyWebUpdate,
      dismissSuggestion,
      suggest,
    ],
  )

  const closeGuide = useCallback(() => {
    dismissSuggestion()
    setGuideOpen(false)
  }, [dismissSuggestion])

  return (
    <MobileAppContext.Provider value={value}>
      {children}
      {guideOpen && !isNativeApp() ? <InstallGuide onClose={closeGuide} /> : null}
    </MobileAppContext.Provider>
  )
}
