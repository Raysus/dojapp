import { openAndroidPackage, useMobileApp } from './mobileAppContext'

export default function AppUpdateBar() {
  const mobile = useMobileApp()
  if (!mobile) return null

  if (mobile.shellUpdate) {
    const update = mobile.shellUpdate
    return (
      <div className="appUpdateBar" role="status">
        <p>
          Hay una versión nueva ({update.version}).
          {update.notes ? ` ${update.notes}` : ''} Si Android rechaza la actualización, conserva la app y
          consulta la guía de instalación antes de desinstalar: podrías tener borradores sin enviar.
        </p>
        <a className="button secondary" href="/instalar">
          Guía de instalación
        </a>
        <button className="button secondary" type="button" onClick={mobile.dismissShellUpdate}>
          Después
        </button>
        <button className="button" type="button" onClick={() => void openAndroidPackage(update.apkUrl)}>
          Actualizar
        </button>
      </div>
    )
  }

  if (mobile.webUpdateReady) {
    return (
      <div className="appUpdateBar" role="status">
        <p>Hay una versión nueva de Dojirapp.</p>
        <button className="button" type="button" onClick={mobile.applyWebUpdate}>
          Recargar
        </button>
      </div>
    )
  }

  if (mobile.installSuggested) return <aside className="appUpdateBar" aria-label="Instalación opcional">
    <p>Agrega Dojirapp al inicio de tu teléfono cuando quieras.</p>
    <button className="button secondary small" type="button" onClick={mobile.openInstallGuide}>Ver cómo instalar</button>
    <button className="button ghost small" type="button" onClick={mobile.dismissInstallSuggestion}>Seguir en el navegador</button>
  </aside>

  return null
}
