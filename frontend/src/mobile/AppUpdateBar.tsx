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
          {update.notes ? ` ${update.notes}` : ''} Instálala encima: tu cuenta sigue.
        </p>
        <button className="button secondary" type="button" onClick={mobile.dismissShellUpdate}>
          Después
        </button>
        <button
          className="button"
          type="button"
          onClick={() => void openAndroidPackage(update.apkUrl)}
        >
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

  return null
}
