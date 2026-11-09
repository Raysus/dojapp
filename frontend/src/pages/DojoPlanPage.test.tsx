import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import DojoPlanPage from './DojoPlanPage'
import * as billing from '../services/billing.service'

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: { sub: 'sensei', role: 'PROFESSOR', email: 'sensei@dojo.cl' } }),
}))

vi.mock('../services/billing.service', () => ({
  getDojoBilling: vi.fn(),
  syncDojoBilling: vi.fn(),
  listPublicPlans: vi.fn(),
  listPlanCharges: vi.fn(),
  startPlanCheckout: vi.fn(),
  cancelPlanSubscription: vi.fn(),
}))

const plans: billing.PublicBillingPlan[] = [
  {
    slug: 'dojo',
    name: 'Hajime',
    description: null,
    maxActiveStudents: 10,
    priceCents: 0,
    currency: 'CLP',
    requiresQuote: false,
    highlighted: false,
    features: [],
  },
  {
    slug: 'escuela',
    name: 'Escuela',
    description: null,
    maxActiveStudents: 35,
    priceCents: 24900,
    currency: 'CLP',
    requiresQuote: false,
    highlighted: true,
    features: [],
  },
  {
    slug: 'honbu',
    name: 'Honbu',
    description: null,
    maxActiveStudents: 100,
    priceCents: 32900,
    currency: 'CLP',
    requiresQuote: false,
    highlighted: false,
    features: [],
  },
]

const freeUsage: billing.BillingUsage = {
  dojoId: 'd1',
  planId: 'p-dojo',
  planSlug: 'dojo',
  planName: 'Hajime',
  priceCents: 0,
  currency: 'CLP',
  requiresQuote: false,
  used: 8,
  cap: 10,
  atCap: false,
  status: 'ACTIVE',
  provider: 'NONE',
  nextChargeAt: null,
  endsAt: null,
  payerEmail: null,
  onlinePayments: true,
}

function renderPage(path = '/dojos/d1/plan') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/dojos/:dojoId/plan" element={<DojoPlanPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('DojoPlanPage', () => {
  beforeEach(() => {
    vi.mocked(billing.listPublicPlans).mockResolvedValue(plans)
    vi.mocked(billing.listPlanCharges).mockResolvedValue([])
    vi.mocked(billing.startPlanCheckout).mockReset()
  })

  it('asks for the Mercado Pago email before sending the sensei to pay', async () => {
    vi.mocked(billing.getDojoBilling).mockResolvedValue(freeUsage)
    vi.mocked(billing.startPlanCheckout).mockRejectedValue(new Error('stop'))
    renderPage()

    const buttons = await screen.findAllByRole('button', { name: 'Elegir este plan' })
    await userEvent.click(buttons[0])

    const email = screen.getByLabelText('Correo de tu cuenta de Mercado Pago')
    expect(email).toHaveValue('sensei@dojo.cl')
    await userEvent.clear(email)
    await userEvent.type(email, 'pagos@dojo.cl')
    await userEvent.click(screen.getByRole('button', { name: 'Ir a Mercado Pago' }))

    expect(billing.startPlanCheckout).toHaveBeenCalledWith('d1', 'escuela', 'pagos@dojo.cl', plans[1].priceCents)
  })

  it('opens the checkout of the plan picked at signup', async () => {
    vi.mocked(billing.getDojoBilling).mockResolvedValue({ ...freeUsage, used: 0 })
    renderPage('/dojos/d1/plan?elegir=honbu')

    expect(await screen.findByText(/Para activar el plan Honbu, completa el pago con Mercado Pago/)).toBeInTheDocument()
    expect(screen.getByLabelText('Correo de tu cuenta de Mercado Pago')).toHaveValue('sensei@dojo.cl')
    expect(screen.getByText(/monto mensual de esta alta es\s+\$32\.900/)).toBeInTheDocument()
  })

  it('hides plans too small for the roster and points to contact while online payment is off', async () => {
    vi.mocked(billing.getDojoBilling).mockResolvedValue({ ...freeUsage, used: 40, onlinePayments: false })
    renderPage()

    expect(await screen.findByText('Tienes 40 alumnos y este plan admite hasta 35.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Escríbenos para cambiarte' })).toHaveAttribute('href', '/planes')
    expect(screen.queryByRole('button', { name: 'Elegir este plan' })).not.toBeInTheDocument()
  })

  it('shows the next charge and lets the sensei stop paying', async () => {
    const usage: billing.BillingUsage = {
      ...freeUsage,
      planSlug: 'honbu',
      planName: 'Honbu',
      priceCents: 32900,
      agreedAmountCents: 41900,
      cap: 100,
      provider: 'MERCADOPAGO',
      payerEmail: 'pagos@dojo.cl',
      nextChargeAt: '2026-11-09T13:00:00.000Z',
    }
    vi.mocked(billing.getDojoBilling).mockResolvedValue(usage)
    vi.mocked(billing.syncDojoBilling).mockResolvedValue(usage)
    renderPage()

    expect(await screen.findByText('Pago automático')).toBeInTheDocument()
    expect(screen.getByText(/Monto mensual pactado \$41\.900/)).toBeInTheDocument()
    expect(screen.getByText(/Precio público para nuevas altas de este plan \$32\.900/)).toBeInTheDocument()
    expect(screen.getByText(/Próximo cobro: 9 de noviembre de 2026/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dejar de pagar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cambiar a este plan' })).toBeInTheDocument()
  })
})
