import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PushNoticesCard from './PushNoticesCard'
import { getPushState } from '../services/push.service'

vi.mock('../services/push.service', () => ({
  getPushState: vi.fn(),
  savePushPreferences: vi.fn(),
  savePushDevice: vi.fn(),
  clearPushDevices: vi.fn(),
}))

const state = {
  configured: true,
  publicKey: 'AQ',
  classOn: true,
  examOn: true,
  feeOn: true,
  subscribed: false,
}

describe('PushNoticesCard', () => {
  beforeEach(() => {
    vi.mocked(getPushState).mockResolvedValue(state)
  })

  it('offers class, exam and fee notices to a professor', async () => {
    render(<PushNoticesCard role="PROFESSOR" />)
    expect(await screen.findByRole('checkbox', { name: /Clase/ })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Exámenes e informes/ })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Cobros/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Activar avisos' })).toBeInTheDocument()
  })

  it('offers the monthly fee reminder to students and guardians', async () => {
    render(<PushNoticesCard role="STUDENT" />)
    expect(await screen.findByRole('checkbox', { name: /Clase/ })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Mensualidad/ })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Cobros/ })).not.toBeInTheDocument()
  })
})
