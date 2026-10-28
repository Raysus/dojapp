vi.mock('../components/ImportColumnMapper',()=>({default:()=>null}));
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BankReconciliationPage from './BankReconciliationPage'
import * as imports from '../services/recordImports.service'
import { readSpreadsheet } from '../utils/spreadsheet'

const network = vi.hoisted(() => ({ online: true }))
vi.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => network.online }))
vi.mock('../utils/spreadsheet', () => ({ readSpreadsheet: vi.fn() }))
vi.mock('../services/recordImports.service', () => ({ previewBank: vi.fn(), confirmBank: vi.fn() }))
const raw = [{ line: 2, date: '2026-01-05', reference: 'BANK-001', amountCents: 30000, description: 'Transferencia' }]
const sample = (): imports.BankPreview => ({
  readyCount: 1, existingCount: 0, duplicateCount: 0, errorCount: 0, canConfirm: true, previewToken: 'signed-preview',
  rows: [{ line: 2, date: '2026-01-05', reference: 'BANK-001', amountCents: 30000, status: 'READY', problems: [] }],
  charges: [{ id: 'charge-1', title: 'Mensualidad enero', studentName: 'Ana', amountCents: 30000, updatedAt: '2026-01-01T12:00:00Z' }],
})
const page = () => <MemoryRouter initialEntries={['/dojos/school/conciliacion-bancaria']}><Routes><Route path="/dojos/:dojoId/conciliacion-bancaria" element={<BankReconciliationPage />} /></Routes></MemoryRouter>
async function loadPreview() {
  await userEvent.upload(screen.getByLabelText('Cartola Excel o CSV'), new File(['test'], 'cartola.csv', { type: 'text/csv' }))
  await userEvent.click(screen.getByRole('button', { name: 'Comprobar cartola sin guardar' }))
  await screen.findByRole('heading', { name: '2. Revisar y asignar cobros' })
}
describe('bank statement reconciliation', () => {
  beforeEach(() => {
    vi.resetAllMocks(); network.online = true
    vi.mocked(readSpreadsheet).mockResolvedValue([['Fecha', 'Referencia', 'Abono', 'Cargo', 'Descripción'], ['2026-01-05', 'BANK-001', '30000', '0', 'Transferencia']])
    vi.mocked(imports.previewBank).mockResolvedValue(sample())
    vi.mocked(imports.confirmBank).mockResolvedValue({ id: 'batch-1', count: 1, repeated: false })
  })
  it('does not choose a suggested match or save until both selection and confirmation are explicit', async () => {
    render(page()); await loadPreview()
    expect(imports.previewBank).toHaveBeenCalledWith('school', raw)
    const choose = screen.getByLabelText('Cobro para el abono de la fila 2')
    expect(choose).toHaveValue('')
    expect(screen.getByRole('checkbox')).toBeDisabled()
    expect(imports.confirmBank).not.toHaveBeenCalled()
    await userEvent.selectOptions(choose, 'charge-1')
    expect(screen.getByRole('button', { name: 'Confirmar 1 conciliación' })).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox'))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar 1 conciliación' }))
    expect(imports.confirmBank).toHaveBeenCalledWith('school', raw, 'signed-preview', [{ line: 2, entryId: 'charge-1', expectedAmountCents: 30000, expectedUpdatedAt: '2026-01-01T12:00:00Z' }])
    expect(await screen.findByText(/Conciliación confirmada/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })
  it('keeps the uploaded source but requires a fresh review after a stale balance conflict', async () => {
    vi.mocked(imports.confirmBank).mockRejectedValue({ isAxiosError: true, response: { data: { message: 'El saldo cambió. Revisa nuevamente.' } } })
    render(page()); await loadPreview()
    await userEvent.selectOptions(screen.getByLabelText('Cobro para el abono de la fila 2'), 'charge-1')
    await userEvent.click(screen.getByRole('checkbox'))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar 1 conciliación' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('El saldo cambió')
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Comprobar cartola sin guardar' })).toBeEnabled()
  })
  it('does not offer write actions for invalid or already reconciled rows', async () => {
    vi.mocked(imports.previewBank).mockResolvedValue({ ...sample(), readyCount: 0, errorCount: 1, canConfirm: false, previewToken: null, rows: [{ ...sample().rows[0], status: 'ERROR', problems: ['La referencia se repite.'] }] })
    render(page()); await loadPreview()
    expect(screen.getByText('La referencia se repite.')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Cobro para el abono de la fila 2')).not.toBeInTheDocument()
  })
  it('retains choices across a connection loss and disables payment confirmation offline', async () => {
    const view = render(page()); await loadPreview()
    await userEvent.selectOptions(screen.getByLabelText('Cobro para el abono de la fila 2'), 'charge-1')
    await userEvent.click(screen.getByRole('checkbox'))
    network.online = false; view.rerender(page())
    expect(screen.getByLabelText('Cobro para el abono de la fila 2')).toHaveValue('charge-1')
    expect(screen.getByRole('button', { name: 'Confirmar 1 conciliación' })).toBeDisabled()
    expect(imports.confirmBank).not.toHaveBeenCalled()
  })
  it('prevents repeated submission while confirmation is pending', async () => {
    let finish!: (value: imports.ImportReceipt) => void
    vi.mocked(imports.confirmBank).mockImplementation(() => new Promise(resolve => { finish = resolve }))
    render(page()); await loadPreview()
    await userEvent.selectOptions(screen.getByLabelText('Cobro para el abono de la fila 2'), 'charge-1')
    await userEvent.click(screen.getByRole('checkbox'))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar 1 conciliación' }))
    expect(screen.getByRole('button', { name: 'Confirmando…' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmando…' }))
    expect(imports.confirmBank).toHaveBeenCalledTimes(1)
    await act(async () => finish({ id: 'batch-1', count: 1, repeated: false }))
    await waitFor(() => expect(screen.queryByRole('checkbox')).not.toBeInTheDocument())
  })
})
