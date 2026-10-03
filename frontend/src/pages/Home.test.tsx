import { describe, expect, it, vi, beforeEach } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import Home from './Home'
import { renderWithProviders, seedAuthToken } from '../test/test-utils'

vi.mock('../platform/native', () => ({
  isNativeApp: vi.fn(() => false),
}))

vi.mock('../services/billing.service', () => ({
  listPublicPlans: vi.fn().mockResolvedValue([
    {
      slug: 'escuela',
      name: 'Dojo',
      description: 'Una escuela en operación',
      maxActiveStudents: 35,
      priceCents: 20900,
      currency: 'CLP',
      requiresQuote: false,
      highlighted: true,
      features: ['Asistencia'],
    },
  ]),
}))

import { isNativeApp } from '../platform/native'

describe('Home', () => {
  beforeEach(() => {
    vi.mocked(isNativeApp).mockReturnValue(false)
  })

  it('shows the public landing when nobody is signed in', async () => {
    renderWithProviders(<Home />)

    expect(await screen.findByRole('heading', { name: /menos planillas/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /lo que hoy llevas en cuadernos/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Lista' }))
    expect(screen.getByText('Clase de hoy')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Caja' }))
    expect(screen.getByText('El pago va directo a la escuela')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Empezar' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Cómo funciona' }).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('tab', { name: /Verde/ }))
    expect(screen.getByRole('button', { name: /Combate/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Criterio de examen/i })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: /adelantarle el criterio de examen/i }))
    expect(screen.getByRole('button', { name: /Criterio de examen/i })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Instructor' }))
    expect(screen.getByRole('heading', { name: 'No ocupa cupo' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: /Niveles/i }))
    fireEvent.click(screen.getByRole('tab', { name: 'Intermedio' }))
    expect(screen.queryByRole('button', { name: /Combate/i })).not.toBeInTheDocument()
    expect(screen.getByText(/¿Sirve para mi arte marcial/i)).toBeInTheDocument()
  })

  it('sends professors to their panel', async () => {
    seedAuthToken({ sub: '1', email: 'sensei@dojo.cl', role: 'PROFESSOR' })

    renderWithProviders(
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/professor" element={<div>Panel sensei</div>} />
      </Routes>,
    )

    await waitFor(() => {
      expect(screen.getByText('Panel sensei')).toBeInTheDocument()
    })
  })

  it('sends native guests to login', async () => {
    vi.mocked(isNativeApp).mockReturnValue(true)

    renderWithProviders(
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<div>Página de login</div>} />
      </Routes>,
    )

    await waitFor(() => {
      expect(screen.getByText('Página de login')).toBeInTheDocument()
    })
  })
})
