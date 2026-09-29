import { describe, expect, it } from 'vitest'
import type { TournamentEntry } from '../services/tournaments.service'
import { categoryRuleText, medalTable, medalsText, roundLabel, scoreboardLink } from './tournament'

const entry = (over: Partial<TournamentEntry>): TournamentEntry => ({
  id: 'e',
  categoryId: 'c',
  userId: null,
  name: 'X',
  clubName: null,
  gender: null,
  weightKg: null,
  place: null,
  resultNote: null,
  grade: null,
  age: null,
  ...over,
})

describe('tournament helpers', () => {
  it('names rounds from the final backwards', () => {
    expect(roundLabel(3, 3)).toBe('Final')
    expect(roundLabel(2, 3)).toBe('Semifinal')
    expect(roundLabel(1, 3)).toBe('Cuartos')
    expect(roundLabel(1, 6)).toBe('Ronda 1')
  })

  it('summarizes medals and category rules', () => {
    expect(medalsText({ gold: 2, silver: 0, bronze: 1 })).toBe('2 oro · 1 bronce')
    expect(medalsText({ gold: 0, silver: 0, bronze: 0 })).toBe('Sin medallas')
    expect(
      categoryRuleText({ gender: 'F', minAge: 10, maxAge: 11, minWeight: null, maxWeight: 40 }),
    ).toBe('Damas · 10–11 años · −40 kg')
  })

  it('opens the kumite scoreboard with both names', () => {
    const link = scoreboardLink(
      'KUMITE',
      'Kumite infantil',
      entry({ name: 'Ana Pérez' }),
      entry({ name: 'Pedro Soto', clubName: 'Club Norte' }),
    )
    const params = new URLSearchParams(link.split('#')[1])
    expect(link.startsWith('/descargas/marcadores/marcador-kumite.html#')).toBe(true)
    expect(params.get('aka')).toBe('Ana Pérez')
    expect(params.get('ao')).toBe('Pedro Soto (Club Norte)')
    expect(params.get('cat')).toBe('Kumite infantil')
  })

  it('opens the kata scoreboard with the competitor', () => {
    const params = new URLSearchParams(scoreboardLink('KATA', 'Kata', entry({ name: 'Ana' }), undefined).split('#')[1])
    expect(params.get('competitor')).toBe('Ana')
  })

  it('ranks clubs by gold, then silver, then bronze', () => {
    const table = medalTable(
      [
        entry({ userId: 'u1', place: 2 }),
        entry({ userId: 'u2', place: 3 }),
        entry({ clubName: 'Club Norte', place: 1 }),
        entry({ clubName: 'Club Sur', place: 3 }),
        entry({ clubName: 'Club Sur', place: null }),
      ],
      'Shodan',
    )
    expect(table.map(r => r.club)).toEqual(['Club Norte', 'Shodan', 'Club Sur'])
    expect(table[1]).toEqual({ club: 'Shodan', gold: 0, silver: 1, bronze: 1 })
  })
})
