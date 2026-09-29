export type InstallChannel = 'ios' | 'android'

export type PhonePlatform = InstallChannel | 'desktop'

export type InstallStep = {
  title: string
  detail: string
}

export function detectPhonePlatform(
  userAgent: string,
  maxTouchPoints = 0,
  platform = '',
): PhonePlatform {
  const ios =
    /iPad|iPhone|iPod/i.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1)
  if (ios) return 'ios'
  if (/Android/i.test(userAgent)) return 'android'
  return 'desktop'
}

export function stepsFor(channel: InstallChannel, apkReady: boolean): InstallStep[] {
  if (channel === 'ios') {
    return [
      {
        title: 'Abre Safari',
        detail: 'Tiene que ser Safari. En Chrome del iPhone no aparece Agregar a inicio.',
      },
      {
        title: 'Toca Compartir',
        detail: 'El cuadrado con la flecha, en la barra de abajo.',
      },
      {
        title: 'Agregar a inicio',
        detail: 'Confirma el nombre Dojirapp.',
      },
      {
        title: 'Entra por el ícono',
        detail: 'Usa el mismo correo de la escuela. Después no hace falta el navegador.',
      },
    ]
  }

  if (apkReady) {
    return [
      {
        title: 'Descarga el archivo',
        detail: 'Es la app de Dojirapp. Todavía no está en la Play Store.',
      },
      {
        title: 'Permite instalar',
        detail: 'Android pregunta si confías en el navegador. Acepta solo esta vez.',
      },
      {
        title: 'Ábrela e inicia sesión',
        detail: 'El mismo correo y contraseña. Si ya la tenías, instala encima: la cuenta sigue.',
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
