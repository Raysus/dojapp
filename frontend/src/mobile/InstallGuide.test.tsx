import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InstallGuidePanel } from './InstallGuide'

describe('InstallGuidePanel', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the iPhone steps and a way to dismiss', () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    render(<InstallGuidePanel channel="ios" onDismiss={() => undefined} />)
    expect(screen.getByRole('heading', { name: 'Dojirapp en tu teléfono' })).toBeInTheDocument()
    expect(screen.getByText('Abre Safari')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ahora no' })).toBeInTheDocument()
  })
})
