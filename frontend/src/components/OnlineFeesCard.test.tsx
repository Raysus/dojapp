import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as fees from '../services/fees.service'
import MyFeeCard from './MyFeeCard'
import OnlineFeesCard from './OnlineFeesCard'

vi.mock('../services/fees.service', () => ({
  getPaymentAccount: vi.fn(),
  connectPaymentAccount: vi.fn(),
  disconnectPaymentAccount: vi.fn(),
  startFeeCheckout: vi.fn(),
}))

const myFee: fees.MyFee = {
  dojoId: 'd1',
  dojoName: 'Dojo Central',
  plan: { name: 'Mensualidad general', amountCents: 30000 },
  agreement: null,
  amountCents: 30000,
  dueDay: 5,
  onlinePayment: true,
  dues: [
    { id: 'due-oct', period: '2026-10', label: 'octubre 2026', amountCents: 30000, status: 'PENDING', dueOn: '2026-10-05', overdue: true },
    { id: 'due-sep', period: '2026-09', label: 'septiembre 2026', amountCents: 30000, status: 'PAID', dueOn: '2026-09-05', overdue: false },
  ],
}

describe('OnlineFeesCard', () => {
  beforeEach(() => vi.resetAllMocks())

  it('stays hidden while online payment is not enabled', async () => {
    vi.mocked(fees.getPaymentAccount).mockResolvedValue({ enabled: false, feePercent: 1, account: null })
    const { container } = render(
      <MemoryRouter>
        <OnlineFeesCard dojoId="d1" />
      </MemoryRouter>,
    )
    await vi.waitFor(() => expect(fees.getPaymentAccount).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('explains the fee and asks the sensei to connect', async () => {
    vi.mocked(fees.getPaymentAccount).mockResolvedValue({ enabled: true, feePercent: 0, account: null })
    vi.mocked(fees.connectPaymentAccount).mockRejectedValue(new Error('stop'))
    render(
      <MemoryRouter>
        <OnlineFeesCard dojoId="d1" />
      </MemoryRouter>,
    )
    expect(await screen.findByText(/comisión de Dojirapp para nuevos cobros en línea es de 0 %/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'verificación en dos pasos' })).toHaveAttribute('href', '/account?seccion=seguridad')
    await userEvent.click(screen.getByRole('button', { name: 'Conectar Mercado Pago' }))
    expect(fees.connectPaymentAccount).toHaveBeenCalledWith('d1')
  })

  it('confirms the connection when Mercado Pago sends the sensei back', async () => {
    vi.mocked(fees.getPaymentAccount).mockResolvedValue({
      enabled: true,
      feePercent: 1,
      account: { nickname: 'SENSEIJUAN', connectedAt: '2026-10-07T12:00:00.000Z' },
    })
    render(
      <MemoryRouter initialEntries={['/dojos/d1/mensualidades?mp=conectado']}>
        <OnlineFeesCard dojoId="d1" />
      </MemoryRouter>,
    )
    expect(await screen.findByText(/Cuenta de Mercado Pago conectada/)).toBeInTheDocument()
    expect(screen.getByText(/Cuenta vinculada: SENSEIJUAN/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desconectar' })).toBeInTheDocument()
  })
})

describe('MyFeeCard', () => {
  beforeEach(() => vi.resetAllMocks())

  it('offers to pay only the pending fees when the school takes payments online', async () => {
    vi.mocked(fees.startFeeCheckout).mockRejectedValue(new Error('stop'))
    render(<MyFeeCard fee={myFee} title="Tu mensualidad" />)
    const pay = screen.getAllByRole('button', { name: 'Pagar' })
    expect(pay).toHaveLength(1)
    await userEvent.click(pay[0])
    expect(fees.startFeeCheckout).toHaveBeenCalledWith('due-oct')
  })

  it('has no pay button when the school collects directly', () => {
    render(<MyFeeCard fee={{ ...myFee, onlinePayment: false }} title="Tu mensualidad" />)
    expect(screen.queryByRole('button', { name: 'Pagar' })).not.toBeInTheDocument()
    expect(screen.getByText(/El pago se realiza directamente a la escuela/)).toBeInTheDocument()
  })
})
