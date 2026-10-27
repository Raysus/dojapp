export type InstallChannel = 'ios' | 'android'

export type PhonePlatform = InstallChannel | 'desktop'

export type InstallStep = {
  title: string
  detail: string
}

export function detectPhonePlatform(userAgent: string, maxTouchPoints = 0, platform = ''): PhonePlatform {
  const ios = /iPad|iPhone|iPod/i.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1)
  if (ios) return 'ios'
  if (/Android/i.test(userAgent)) return 'android'
  return 'desktop'
}

export function stepsFor(channel: InstallChannel, apkReady: boolean): InstallStep[] {
  if (channel === 'ios') {
    return [
      {
        title: 'Abre Safari',
        detail: 'Abre https://dojirapp.cl en Safari para seguir estos pasos.',
      },
      {
        title: 'Toca Compartir',
        detail: 'Busca Compartir en la barra o en el menú de Safari.',
      },
      {
        title: 'Agregar a inicio',
        detail: 'Confirma el nombre Dojirapp.',
      },
      {
        title: 'Entra por el ícono',
        detail:
          'Es la app web: usa el mismo correo de la escuela. Una APK de Android no se instala en iPhone.',
      },
    ]
  }

  if (apkReady) {
    return [
      {
        title: 'Descarga el archivo',
        detail: 'Descarga únicamente desde dojirapp.cl. Esta descarga directa está fuera de Google Play.',
      },
      {
        title: 'Revisa el aviso de Android',
        detail:
          'Si pide permiso al navegador, comprueba el origen. Si aparece un bloqueo de seguridad, utiliza la app web y comunica el aviso a soporte.',
      },
      {
        title: 'Si ya tienes Dojirapp',
        detail:
          'Si Android rechaza la actualización, conserva la app y consulta soporte antes de desinstalar: podrías tener borradores sin enviar.',
      },
      {
        title: 'Ábrela e inicia sesión',
        detail: 'Usa el mismo correo y contraseña de tu cuenta.',
      },
    ]
  }

  return [
    {
      title: 'Menú de Chrome',
      detail: 'Los tres puntos, arriba a la derecha.',
    },
    {
      title: 'Instalar aplicación',
      detail: 'Si no aparece, elige Agregar a pantalla principal.',
    },
    {
      title: 'Entra por el ícono',
      detail: 'Mismo correo de la escuela.',
    },
  ]
}
