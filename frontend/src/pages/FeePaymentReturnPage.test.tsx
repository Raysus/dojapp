import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as fees from '../services/fees.service'
import FeePaymentReturnPage from './FeePaymentReturnPage'

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: { sub: 'mom', role: 'GUARDIAN', email: 'mama@correo.cl' } }),
}))

vi.mock('../services/fees.service', () => ({
  syncFeeCheckout: vi.fn(),
}))

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <FeePaymentReturnPage />
    </MemoryRouter>,
  )
}

describe('FeePaymentReturnPage', () => {
  beforeEach(() => vi.resetAllMocks())

  it('confirms the paid fee and sends guardians back to their family page', async () => {
    vi.mocked(fees.syncFeeCheckout).mockResolvedValue({
      status: 'PAID',
      paymentStatus: 'approved',
      amountCents: 30000,
      period: 'octubre 2026',
      familyReturn: { studentId: 'kid', dojoId: 'dojo-1' },
    })
    renderAt('/pago-mensualidad?pago=chk-1&collection_status=approved')

    expect(await screen.findByText('¡Pago recibido!')).toBeInTheDocument()
    expect(screen.getByText(/Pagaste la mensualidad de octubre 2026/)).toBeInTheDocument()
    expect(fees.syncFeeCheckout).toHaveBeenCalledWith('chk-1')
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/familia?hijo=kid&dojo=dojo-1&ver=pagos')
  })

  it('tells the family nothing was charged when the payment failed', async () => {
    vi.mocked(fees.syncFeeCheckout).mockResolvedValue({
      status: 'FAILED',
      paymentStatus: 'rejected',
      amountCents: 30000,
      period: 'octubre 2026',
    })
    renderAt('/pago-mensualidad?pago=chk-1')
    expect(await screen.findByText('El pago no se completó')).toBeInTheDocument()
  })
})
