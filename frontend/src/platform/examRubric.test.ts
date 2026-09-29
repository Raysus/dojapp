import { describe, expect, it } from 'vitest'
import { draftAverage, emptyRubric, formatScore, parseScore, rubricAverage, rubricToEvaluation } from './examRubric'

describe('exam rubric', () => {
  it('reads Chilean grades with comma or dot', () => {
    expect(parseScore('5,5')).toBe(5.5)
    expect(parseScore(' 6 ')).toBe(6)
    expect(parseScore('7.0')).toBe(7)
    expect(parseScore('')).toBeNull()
    expect(parseScore('8')).toBe('invalid')
    expect(parseScore('0,5')).toBe('invalid')
    expect(parseScore('5,55')).toBe('invalid')
  })

  it('averages only the graded parts', () => {
    expect(rubricAverage({ kihon: 6, kata: 5.5, kumite: 5, attitude: 7 })).toBe(5.9)
    expect(rubricAverage({ kata: 4 })).toBe(4)
    expect(rubricAverage({})).toBeNull()
    expect(formatScore(5.9)).toBe('5,9')
  })

  it('builds the evaluation or explains the bad grade', () => {
    const draft = emptyRubric()
    draft.scores.kata = '6,5'
    draft.scores.attitude = '7'
    draft.notes = '  Buen kiai  '
    expect(rubricToEvaluation(draft)).toEqual({ ok: true, notes: 'Buen kiai', scores: { kata: 6.5, attitude: 7 } })
    expect(draftAverage(draft)).toBe(6.8)

    draft.scores.kumite = '9'
    expect(rubricToEvaluation(draft)).toEqual({ ok: false, error: 'La nota de Kumite debe ir de 1,0 a 7,0' })
  })
})
