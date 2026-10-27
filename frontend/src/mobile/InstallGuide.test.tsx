import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InstallGuidePanel } from './InstallGuide'

function publishedApk() {
  const manifest = new Response(
    JSON.stringify({
      version: '1.0.1',
      versionCode: 2,
      notes: '',
      apkPath: '/descargas/dojirapp.apk',
    }),
  )
  Object.defineProperty(manifest, 'url', { value: 'https://dojirapp.cl/mobile-release.json' })
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(manifest)
      .mockResolvedValue(
        new Response(null, { headers: { 'content-type': 'application/vnd.android.package-archive' } }),
      ),
  )
}

describe('InstallGuidePanel', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('shows the iPhone web steps and a way to dismiss without offering an Android APK', async () => {
    publishedApk()
    render(<InstallGuidePanel channel="ios" onDismiss={() => undefined} />)
    expect(screen.getByRole('heading', { name: 'Dojirapp en tu teléfono' })).toBeInTheDocument()
    expect(screen.getByText('Abre Safari')).toBeInTheDocument()
    expect(screen.getByText(/Una APK de Android no se instala en iPhone/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ahora no' })).toBeInTheDocument()
    expect(screen.queryByText('Instalación alternativa mediante APK')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Descargar APK de Android' })).not.toBeInTheDocument()
    // Let the availability request finish without changing the iPhone guide.
    await screen.findByText(/su disponibilidad depende del navegador/)
  })

  it('keeps web installation primary even when the APK is downloadable', async () => {
    publishedApk()
    render(<InstallGuidePanel channel="android" />)
    const alternative = await screen.findByText('Instalación alternativa mediante APK')
    expect(screen.getByText('Instalar aplicación')).toBeInTheDocument()
    expect(alternative.closest('details')).not.toHaveAttribute('open')
    expect(screen.getByRole('link', { name: 'Descargar APK de Android' })).not.toBeVisible()
    await userEvent.click(alternative)
    expect(screen.getByRole('link', { name: 'Descargar APK de Android' })).toHaveAttribute(
      'href',
      'https://dojirapp.cl/descargas/dojirapp.apk',
    )
    expect(screen.getByText(/La edición Android 1.0.1 se distribuyó como versión de pruebas/)).toBeVisible()
    expect(screen.getByText(/podrías tener borradores sin enviar/)).toBeVisible()
  })

  it('keeps the web guide available if checking the download fails', () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    render(<InstallGuidePanel channel="android" />)
    expect(screen.getByText('Instalar aplicación')).toBeInTheDocument()
    expect(screen.getByText(/Mantén activadas las protecciones del teléfono/)).toBeInTheDocument()
    expect(screen.queryByText('Instalación alternativa mediante APK')).not.toBeInTheDocument()
  })

  it('uses the browser installation prompt only after the user presses the web install button', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    render(<InstallGuidePanel channel="android" />)
    const prompt = vi.fn().mockResolvedValue(undefined)
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    })
    fireEvent(window, event)
    expect(event.defaultPrevented).toBe(true)
    expect(prompt).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Instalar app web' }))
    expect(prompt).toHaveBeenCalledOnce()
    expect(screen.queryByRole('button', { name: 'Instalar app web' })).not.toBeInTheDocument()
  })

  it('can change platform on a computer without keeping Android download controls on iPhone', async () => {
    publishedApk()
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Desktop browser')
    render(<InstallGuidePanel />)
    await screen.findByText('Instalación alternativa mediante APK')
    await userEvent.click(screen.getByRole('tab', { name: 'iPhone' }))
    expect(screen.getByText('Abre Safari')).toBeInTheDocument()
    expect(screen.queryByText('Instalación alternativa mediante APK')).not.toBeInTheDocument()
    expect(screen.queryByText(/Samsung bloquea/)).not.toBeInTheDocument()
  })
})
