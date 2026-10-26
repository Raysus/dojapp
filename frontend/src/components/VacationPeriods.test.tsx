import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import VacationPeriods from './VacationPeriods'
import * as operations from '../services/schoolOperations.service'

const network = vi.hoisted(() => ({ online: true }))
vi.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => network.online }))
vi.mock('../utils/eventFormat', () => ({ todayInChile: () => '2026-10-26' }))
vi.mock('../services/schoolOperations.service', () => ({
  CALENDAR_CHANGED: 'dojirapp:calendar-changed',
  readVacationPeriods: vi.fn(),
  createVacationPeriod: vi.fn(),
  updateVacationPeriod: vi.fn(),
  withdrawVacationPeriod: vi.fn(),
}))
const vacation = (patch: Partial<operations.VacationPeriod> = {}): operations.VacationPeriod => ({
  id: 'vacation-1', dojoId: 'dojo-1', startDate: '2026-12-21', endDate: '2027-01-04',
  note: 'Receso de verano', version: 'version-1', cancelledFrom: null, ...patch,
})
const fillForm = () => {
  fireEvent.change(screen.getByLabelText('Inicio del receso'), { target: { value: '2026-12-21' } })
  fireEvent.change(screen.getByLabelText('Término del receso'), { target: { value: '2027-01-04' } })
  fireEvent.change(screen.getByLabelText('Motivo visible para las familias'), { target: { value: '  Receso de verano  ' } })
}

describe('VacationPeriods', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    network.online = true
    vi.mocked(operations.readVacationPeriods).mockResolvedValue([])
    vi.mocked(operations.createVacationPeriod).mockResolvedValue(vacation())
    vi.mocked(operations.updateVacationPeriod).mockResolvedValue(vacation({ version: 'version-2' }))
    vi.mocked(operations.withdrawVacationPeriod).mockResolvedValue(vacation({ cancelledFrom: '2026-10-26' }))
  })
  afterEach(() => vi.restoreAllMocks())

  it('lets families read periods without editing controls', async () => {
    vi.mocked(operations.readVacationPeriods).mockResolvedValue([vacation()])
    render(<VacationPeriods dojoId="dojo-1" manage={false} onSaved={vi.fn()} />)
    expect(await screen.findByText('Receso de verano')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar período' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Agregar vacaciones o receso' })).not.toBeInTheDocument()
  })

  it('creates a period and refreshes the calendar only after successful persistence', async () => {
    const onSaved = vi.fn()
    const changed = vi.fn()
    window.addEventListener(operations.CALENDAR_CHANGED, changed)
    render(<VacationPeriods dojoId="dojo-1" manage onSaved={onSaved} />)
    await screen.findByText('No hay períodos de vacaciones vigentes o futuros.')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar vacaciones o receso' }))
    fillForm()
    await userEvent.click(screen.getByRole('button', { name: 'Guardar período' }))
    expect(operations.createVacationPeriod).toHaveBeenCalledWith('dojo-1', { startDate: '2026-12-21', endDate: '2027-01-04', note: 'Receso de verano' })
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(changed).toHaveBeenCalledTimes(1)
    expect(operations.readVacationPeriods).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
    window.removeEventListener(operations.CALENDAR_CHANGED, changed)
  })

  it('edits a future period with its own identifier and version', async () => {
    vi.mocked(operations.readVacationPeriods).mockResolvedValue([vacation()])
    render(<VacationPeriods dojoId="dojo-1" manage onSaved={vi.fn()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Editar período' }))
    fireEvent.change(screen.getByLabelText('Término del receso'), { target: { value: '2027-01-10' } })
    await userEvent.click(screen.getByRole('button', { name: 'Guardar período' }))
    expect(operations.updateVacationPeriod).toHaveBeenCalledWith('dojo-1', 'vacation-1', { startDate: '2026-12-21', endDate: '2027-01-10', note: 'Receso de verano' }, 'version-1')
    expect(operations.createVacationPeriod).not.toHaveBeenCalled()
  })

  it('preserves a started period beginning and limits the new end to today or later', async () => {
    vi.mocked(operations.readVacationPeriods).mockResolvedValue([vacation({ startDate: '2026-10-20' })])
    render(<VacationPeriods dojoId="dojo-1" manage onSaved={vi.fn()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Editar período' }))
    expect(screen.getByLabelText('Inicio del receso')).toHaveAttribute('readonly')
    expect(screen.getByLabelText('Inicio del receso')).toHaveValue('2026-10-20')
    expect(screen.getByLabelText('Término del receso')).toHaveAttribute('min', '2026-10-26')
  })

  it('keeps local edits on a version conflict and does not report success', async () => {
    const onSaved = vi.fn()
    vi.mocked(operations.readVacationPeriods).mockResolvedValue([vacation()])
    vi.mocked(operations.updateVacationPeriod).mockRejectedValue({ isAxiosError: true, response: { data: { message: 'El período cambió. Actualiza antes de guardar.' } } })
    render(<VacationPeriods dojoId="dojo-1" manage onSaved={onSaved} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Editar período' }))
    fireEvent.change(screen.getByLabelText('Término del receso'), { target: { value: '2027-01-10' } })
    await userEvent.click(screen.getByRole('button', { name: 'Guardar período' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('El período cambió')
    expect(screen.getByLabelText('Término del receso')).toHaveValue('2027-01-10')
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('requires confirmation and the version when withdrawing', async () => {
    vi.mocked(operations.readVacationPeriods).mockResolvedValue([vacation()])
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<VacationPeriods dojoId="dojo-1" manage onSaved={vi.fn()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Retirar período' }))
    expect(operations.withdrawVacationPeriod).not.toHaveBeenCalled()
    confirm.mockReturnValue(true)
    await userEvent.click(screen.getByRole('button', { name: 'Retirar período' }))
    expect(operations.withdrawVacationPeriod).toHaveBeenCalledWith('dojo-1', 'vacation-1', 'version-1')
  })

  it('requires discarding local edits before loading a fresh version after a conflict', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    vi.mocked(operations.readVacationPeriods).mockResolvedValueOnce([vacation()]).mockResolvedValue([vacation({ version: 'version-2' })])
    vi.mocked(operations.updateVacationPeriod).mockRejectedValueOnce(new Error('conflict')).mockResolvedValue(vacation({ version: 'version-3' }))
    render(<VacationPeriods dojoId="dojo-1" manage onSaved={vi.fn()} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Editar período' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar período' }))
    await screen.findByRole('alert')
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar períodos' }))
    expect(operations.readVacationPeriods).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('form')).toBeInTheDocument()
    confirm.mockReturnValue(true)
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar períodos' }))
    await waitFor(() => expect(operations.readVacationPeriods).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Editar período' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar período' }))
    expect(operations.updateVacationPeriod).toHaveBeenLastCalledWith('dojo-1', 'vacation-1', expect.any(Object), 'version-2')
  })

  it('retains unsaved edits when connectivity changes', async () => {
    const { rerender } = render(<VacationPeriods dojoId="dojo-1" manage onSaved={vi.fn()} />)
    await screen.findByText('No hay períodos de vacaciones vigentes o futuros.')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar vacaciones o receso' }))
    fillForm()
    network.online = false
    rerender(<VacationPeriods dojoId="dojo-1" manage onSaved={vi.fn()} />)
    expect(screen.getByLabelText('Término del receso')).toHaveValue('2027-01-04')
    expect(screen.getByRole('button', { name: 'Guardar período' })).toBeDisabled()
    network.online = true
    rerender(<VacationPeriods dojoId="dojo-1" manage onSaved={vi.fn()} />)
    expect(screen.getByLabelText('Motivo visible para las familias')).toHaveValue('  Receso de verano  ')
    expect(screen.getByRole('button', { name: 'Guardar período' })).toBeEnabled()
  })

  it('does not fetch or allow mutations when offline', () => {
    network.online = false
    render(<VacationPeriods dojoId="dojo-1" manage onSaved={vi.fn()} />)
    expect(screen.getByRole('status')).toHaveTextContent('Sin conexión')
    expect(screen.getByRole('button', { name: 'Agregar vacaciones o receso' })).toBeDisabled()
    expect(operations.readVacationPeriods).not.toHaveBeenCalled()
  })

  it('allows retrying a failed load', async () => {
    vi.mocked(operations.readVacationPeriods).mockRejectedValueOnce(new Error('network')).mockResolvedValue([vacation()])
    render(<VacationPeriods dojoId="dojo-1" manage onSaved={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron consultar')
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar períodos' }))
    expect(await screen.findByText('Receso de verano')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('rejects a reversed period before requesting persistence', async () => {
    render(<VacationPeriods dojoId="dojo-1" manage onSaved={vi.fn()} />)
    await screen.findByText('No hay períodos de vacaciones vigentes o futuros.')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar vacaciones o receso' }))
    fillForm()
    fireEvent.change(screen.getByLabelText('Término del receso'), { target: { value: '2026-12-20' } })
    fireEvent.submit(screen.getByRole('form', { name: 'Nuevo período de vacaciones' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Revisa las fechas')
    expect(operations.createVacationPeriod).not.toHaveBeenCalled()
  })

  it('prevents repeated submissions and editing while a save is pending', async () => {
    let finish!: (period: operations.VacationPeriod) => void
    vi.mocked(operations.createVacationPeriod).mockImplementation(() => new Promise(resolve => { finish = resolve }))
    render(<VacationPeriods dojoId="dojo-1" manage onSaved={vi.fn()} />)
    await screen.findByText('No hay períodos de vacaciones vigentes o futuros.')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar vacaciones o receso' }))
    fillForm()
    const form = screen.getByRole('form', { name: 'Nuevo período de vacaciones' })
    fireEvent.submit(form)
    expect(screen.getByLabelText('Término del receso')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Guardando…' })).toBeDisabled()
    fireEvent.submit(form)
    expect(operations.createVacationPeriod).toHaveBeenCalledTimes(1)
    await act(async () => finish(vacation()))
  })
})
