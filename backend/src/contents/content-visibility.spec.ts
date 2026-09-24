import { isContentOpenToGrade, studentContentWhere } from './content-visibility'

describe('student content visibility', () => {
  it('lets everyone see global material', () => {
    expect(isContentOpenToGrade(null, 1)).toBe(true)
    expect(isContentOpenToGrade(undefined, 4)).toBe(true)
  })

  it('opens current and previous grades only', () => {
    expect(isContentOpenToGrade(2, 2)).toBe(true)
    expect(isContentOpenToGrade(1, 2)).toBe(true)
    expect(isContentOpenToGrade(3, 2)).toBe(false)
  })

  it('builds a query that cannot list future grades', () => {
    expect(studentContentWhere('style-1', 2)).toEqual({
      styleId: 'style-1',
      OR: [{ gradeId: null }, { grade: { order: { lte: 2 } } }],
    })
  })
})
