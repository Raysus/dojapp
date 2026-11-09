import { describe, expect, it, vi, beforeEach } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import Home from './Home'
import { renderWithProviders, seedAuthToken } from '../test/test-utils'

vi.mock('../platform/native', () => ({
  isNativeApp: vi.fn(() => false),
}))

vi.mock('../services/billing.service', () => ({
  getPublicPaymentFee: vi.fn().mockResolvedValue(0),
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
    expect(screen.getByRole('heading', { name: /menos tiempo organizando/i })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: /elige el perfil de ejemplo/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Crear mi escuela' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Cómo funciona' }).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByText('Seguir trabajando cuando no hay señal'))
    expect(screen.getByText(/Antes de salir, descarga las listas/i)).toBeVisible()
    fireEvent.click(screen.getByText('Evaluar y acompañar el avance de cada alumno'))
    expect(screen.getByText(/Define qué evaluar en cada grado/i)).toBeVisible()
    expect(screen.getByText(/¿Sirve para mi arte marcial/i)).toBeInTheDocument()
    fireEvent.click(screen.getByText('¿Cómo recibe los pagos la escuela?'))
    expect(await screen.findByText(/comisión de Dojirapp para nuevos cobros en línea es de 0 %/)).toBeVisible()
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
