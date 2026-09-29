import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AxiosError, AxiosHeaders } from 'axios'
import { describe, expect, it, vi } from 'vitest'
import DiplomaPage from './DiplomaPage'
import { getCertificate } from '../services/gradeRules.service'

vi.mock('../services/gradeRules.service', () => ({ getCertificate: vi.fn() }))

const renderAt = (code: string) =>
  render(
    <MemoryRouter initialEntries={[`/diploma/${code}`]}>
      <Routes>
        <Route path="/diploma/:code" element={<DiplomaPage />} />
      </Routes>
    </MemoryRouter>,
  )

describe('DiplomaPage', () => {
  it('shows a verified diploma ready to print', async () => {
    vi.mocked(getCertificate).mockResolvedValue({
      code: 'ABCDEFGH23',
      number: 42,
      studentName: 'Ana Pérez',
      grade: '5° kyu',
      dojoName: 'Shodan',
      styleName: 'Shotokan',
      organizationName: null,
      issuedAt: '2026-09-29T12:00:00.000Z',
      signedBy: 'Sensei Raúl',
    })
    renderAt('ABCDEFGH23')
    expect(await screen.findByRole('heading', { name: 'Ana Pérez' })).toBeInTheDocument()
    expect(screen.getByText('5° kyu')).toBeInTheDocument()
    expect(screen.getByText('N° 0042')).toBeInTheDocument()
    expect(screen.getByText('Código ABCDE-FGH23')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Diploma verificado')
    expect(screen.getByRole('button', { name: 'Imprimir o guardar PDF' })).toBeInTheDocument()
  })

  it('says so when the code does not exist', async () => {
    const headers = new AxiosHeaders()
    vi.mocked(getCertificate).mockRejectedValue(
      new AxiosError('nf', '404', undefined, undefined, {
        status: 404,
        statusText: 'Not Found',
        data: {},
        headers,
        config: { headers },
      }),
    )
    renderAt('NOPE')
    expect(await screen.findByRole('heading', { name: 'Diploma no encontrado' })).toBeInTheDocument()
  })
})
