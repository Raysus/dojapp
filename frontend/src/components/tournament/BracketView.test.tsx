import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import BracketView from './BracketView'
import type { TournamentCategory, TournamentEntry } from '../../services/tournaments.service'

const entry = (id: string, name: string, extra: Partial<TournamentEntry> = {}): TournamentEntry => ({
  id,
  categoryId: 'k',
  userId: id,
  name,
  clubName: null,
  gender: null,
  weightKg: null,
  place: null,
  resultNote: null,
  grade: null,
  age: null,
  ...extra,
})

const entries = [entry('a', 'Ana'), entry('b', 'Beto'), entry('c', 'Cami', { clubName: 'Club Norte' })]

const category: TournamentCategory = {
  id: 'k',
  name: 'Kumite infantil',
  discipline: 'KUMITE',
  format: 'SINGLE_ELIMINATION',
  gender: 'MIXED',
  minAge: null,
  maxAge: null,
  minWeight: null,
  maxWeight: null,
  minGradeOrder: null,
  maxGradeOrder: null,
  matches: [
    { id: 'm1', round: 1, slot: 0, akaEntryId: 'a', aoEntryId: null, winnerEntryId: 'a', akaScore: null, aoScore: null },
    { id: 'm2', round: 1, slot: 1, akaEntryId: 'b', aoEntryId: 'c', winnerEntryId: null, akaScore: null, aoScore: null },
    { id: 'm3', round: 2, slot: 0, akaEntryId: 'a', aoEntryId: null, winnerEntryId: null, akaScore: null, aoScore: null },
  ],
}

describe('BracketView', () => {
  it('shows rounds, byes and a scoreboard link for the pending match', () => {
    render(<BracketView category={category} entries={entries} busy={false} onDraw={vi.fn()} onPick={vi.fn()} />)
    expect(screen.getByText('Semifinal')).toBeInTheDocument()
    expect(screen.getByText('Final')).toBeInTheDocument()
    expect(screen.getByText('pasa directo')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: 'Abrir marcador en otra pantalla' })
    expect(link.getAttribute('href')).toContain('marcador-kumite.html#')
    expect(decodeURIComponent(link.getAttribute('href')!.replace(/\+/g, ' '))).toContain('ao=Cami (Club Norte)')
  })

  it('picks a winner by tapping the competitor', () => {
    const onPick = vi.fn()
    render(<BracketView category={category} entries={entries} busy={false} onDraw={vi.fn()} onPick={onPick} />)
    fireEvent.click(screen.getByRole('button', { name: /Cami/ }))
    expect(onPick).toHaveBeenCalledWith(category.matches[1], 'c')
  })

  it('asks before redrawing a bracket with results', () => {
    const onDraw = vi.fn()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const decided = {
      ...category,
      matches: category.matches.map(m => (m.id === 'm2' ? { ...m, winnerEntryId: 'b' } : m)),
    }
    render(<BracketView category={decided} entries={entries} busy={false} onDraw={onDraw} onPick={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Volver a sortear' }))
    expect(confirm).toHaveBeenCalled()
    expect(onDraw).not.toHaveBeenCalled()
    confirm.mockRestore()
  })
})
