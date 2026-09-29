import { beforeEach, describe, expect, it } from 'vitest'
import {
  cacheClassPlan,
  cachedClassPlan,
  fitText,
  moveBlock,
  starterBlocks,
  sumMinutes,
  timeline,
} from './lessonPlan'

describe('lesson plan helpers', () => {
  beforeEach(() => localStorage.clear())

  it('starts with a classic 70 minute class', () => {
    const blocks = starterBlocks()
    expect(blocks.map(b => b.kind)).toEqual(['WARMUP', 'KIHON', 'KATA', 'KUMITE', 'CLOSING'])
    expect(sumMinutes(blocks)).toBe(70)
  })

  it('compares the plan with the class length', () => {
    expect(fitText(70, null)).toBe('70 min')
    expect(fitText(90, 90)).toContain('calza justo')
    expect(fitText(70, 90)).toContain('sobran 20')
    expect(fitText(100, 90)).toContain('te pasas por 10')
  })

  it('lays blocks on a minute timeline', () => {
    const rows = timeline(starterBlocks().slice(0, 3))
    expect(rows.map(r => [r.from, r.to])).toEqual([
      [0, 10],
      [10, 30],
      [30, 50],
    ])
  })

  it('moves blocks without falling off the ends', () => {
    expect(moveBlock(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
    expect(moveBlock(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c'])
  })

  it('keeps the class plan for offline use', () => {
    const value = { date: '2026-09-29', slotId: 's1', classMinutes: 90, plan: null, history: [] }
    cacheClassPlan('d1', value)
    expect(cachedClassPlan('d1', '2026-09-29', 's1')).toEqual(value)
    expect(cachedClassPlan('d1', '2026-09-29', '')).toBeNull()
  })
})
