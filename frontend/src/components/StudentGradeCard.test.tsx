import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import StudentGradeCard from './StudentGradeCard'
import { changeStripes, getGradeStatus, type GradeStatus } from '../services/gradeRules.service'

vi.mock('../services/gradeRules.service', () => ({
  getGradeStatus: vi.fn(),
  changeStripes: vi.fn(),
}))

function status(stripes: number): GradeStatus {
  return {
    currentGrade: { id: 'g8', name: '8° kyu' },
    evaluation: {
      gradeId: 'g8',
      stripes,
      maxStripes: 3,
      nextGrade: { id: 'g7', name: '7° kyu' },
      since: '2026-06-10T12:00:00.000Z',
      requirements: {
        configured: true,
        met: false,
        monthsInGrade: 3,
        classesInGrade: 20,
        age: null,
        items: [
          { key: 'months', required: 3, current: 3, met: true },
          { key: 'classes', required: 24, current: 20, met: false },
        ],
        gaps: ['Faltan 4 clases'],
      },
    },
    stripeHistory: [],
  }
}

const renderCard = () =>
  render(
    <MemoryRouter>
      <StudentGradeCard dojoId="dojo-1" studentId="ana" refreshKey={0} />
    </MemoryRouter>,
  )

describe('StudentGradeCard', () => {
  beforeEach(() => {
    vi.mocked(getGradeStatus).mockResolvedValue(status(1))
    vi.mocked(changeStripes).mockResolvedValue(status(2))
  })

  it('shows stripes and what is missing for the next exam', async () => {
    renderCard()
    expect(await screen.findByRole('img', { name: '1 de 3 tiras' })).toBeInTheDocument()
    expect(screen.getByText(/Para rendir 7° kyu/)).toBeInTheDocument()
    expect(screen.getByText('3 de 3 meses en el grado')).toBeInTheDocument()
    expect(screen.getByText('20 de 24 clases desde su último grado')).toBeInTheDocument()
  })

  it('awards a stripe', async () => {
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: '+ Tira' }))
    expect(await screen.findByRole('img', { name: '2 de 3 tiras' })).toBeInTheDocument()
    expect(changeStripes).toHaveBeenCalledWith('dojo-1', 'ana', 1)
  })
})
