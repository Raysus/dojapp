import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import ExamRubricForm from './ExamRubricForm'
import { emptyRubric } from '../platform/examRubric'

function Harness() {
  const [value, setValue] = useState(emptyRubric)
  return <ExamRubricForm idPrefix="t" value={value} onChange={setValue} />
}

describe('ExamRubricForm', () => {
  it('shows the final grade as parts are graded', () => {
    render(<Harness />)
    fireEvent.change(screen.getByLabelText('Kata'), { target: { value: '6,5' } })
    fireEvent.change(screen.getByLabelText('Kumite'), { target: { value: '5' } })
    expect(screen.getByText('5,8')).toBeInTheDocument()
  })

  it('marks a failing average', () => {
    render(<Harness />)
    fireEvent.change(screen.getByLabelText('Kihon'), { target: { value: '3' } })
    expect(screen.getByText('3,0')).toHaveClass('is-low')
  })
})
