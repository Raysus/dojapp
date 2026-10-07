import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import HelpPage from './HelpPage'
import SupportPage from './SupportPage'
import { GUIDES } from '../help/guides'

vi.mock('../components/PublicShell', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/ayuda" element={<HelpPage />} />
        <Route path="/ayuda/:guide" element={<HelpPage />} />
        <Route path="/soporte" element={<SupportPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('HelpPage', () => {
  it('lists every guide, grouped for the sensei and for families', () => {
    renderAt('/ayuda')

    expect(screen.getByRole('heading', { name: 'Para el sensei' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Para alumnos y apoderados' })).toBeInTheDocument()
    for (const guide of GUIDES) {
      expect(screen.getByRole('link', { name: new RegExp(guide.title) })).toHaveAttribute(
        'href',
        `/ayuda/${guide.slug}`,
      )
    }
  })

  it('shows the steps of a guide', () => {
    renderAt('/ayuda/pasar-lista')

    expect(screen.getByRole('heading', { level: 1, name: 'Pasar lista' })).toBeInTheDocument()
    expect(screen.getByText('Toca «Guardar asistencia».')).toBeInTheDocument()
  })

  it('sends unknown guides back to the index', () => {
    renderAt('/ayuda/no-existe')

    expect(screen.getByRole('heading', { level: 1, name: 'Guías paso a paso' })).toBeInTheDocument()
  })

  it('keeps guide slugs unique', () => {
    expect(new Set(GUIDES.map(g => g.slug)).size).toBe(GUIDES.length)
  })
})

describe('SupportPage', () => {
  it('publishes the first-response time of each plan and the outage commitment', () => {
    renderAt('/soporte')

    expect(screen.getByRole('row', { name: 'Hajime 3 días hábiles' })).toBeInTheDocument()
    expect(screen.getByRole('row', { name: 'Red 4 horas hábiles' })).toBeInTheDocument()
    expect(screen.getByText(/respondemos en 4 horas hábiles, cualquiera sea tu plan/)).toBeInTheDocument()
  })
})
