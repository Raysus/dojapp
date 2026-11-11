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
    expect(screen.getByRole('button', { name: 'Imprimir comprobante' })).toBeInTheDocument()
    expect(screen.getByText(/Pagaste la mensualidad de octubre 2026/)).toBeInTheDocument()
    expect(fees.syncFeeCheckout).toHaveBeenCalledWith('chk-1')
    expect(screen.getByRole('link', { name: 'Volver a pagos' })).toHaveAttribute('href', '/familia?hijo=kid&dojo=dojo-1&ver=pagos')
  })

  it.each([
    { testMode: true, paymentStatus: 'approved', title: 'Simulación completada' },
    { testMode: false, paymentStatus: 'completed_requires_review', title: 'Pago en revisión' },
  ])('hides the receipt when the result shows $title', async ({ testMode, paymentStatus, title }) => {
    vi.mocked(fees.syncFeeCheckout).mockResolvedValue({ status: 'PAID', testMode, paymentStatus, amountCents: 30000, period: 'octubre 2026' })
    renderAt('/pago-mensualidad?pago=chk-1')
    expect(await screen.findByText(title)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Imprimir comprobante' })).not.toBeInTheDocument()
  })

  it('shows the combined payment allocations and returns to the same school’s family summary', async () => {
    vi.mocked(fees.syncFeeCheckout).mockResolvedValue({
      status: 'PAID', paymentStatus: 'approved', amountCents: 54000, period: null,
      title: 'Pago conjunto de la familia', familySummaryDojoId: 'dojo-2',
      allocations: [
        { id: 'a', studentName: 'Irene', title: 'Mensualidad', amountCents: 31000 },
        { id: 'b', studentName: 'Matías', title: 'Mensualidad', amountCents: 23000 },
      ],
    })
    renderAt('/pago-mensualidad?pago=grupo')
    const details = await screen.findByRole('region', { name: 'Detalle por alumno' })
    expect(details).toHaveTextContent(/Irene.*31\.000.*Matías.*23\.000/)
    expect(screen.getByRole('link', { name: 'Volver a pagos de la familia' })).toHaveAttribute('href', '/familia?dojo=dojo-2&ver=pagos&resumen=1')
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
