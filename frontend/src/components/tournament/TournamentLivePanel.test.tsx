import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import TournamentLivePanel from './TournamentLivePanel';
import type { TournamentDetail } from '../../services/tournaments.service';
const detail: TournamentDetail = { id: 't', title: 'Copa', date: '2099-10-20', hosted: true, place: null, notes: '', medals: { gold: 0, silver: 0, bronze: 0 },
  entries: ['Ana', 'Beto'].map((name, i) => ({ id: `e${i}`, name, categoryId: 'c', userId: null, clubName: null, gender: null, weightKg: null, place: null, resultNote: null, grade: null, age: null })),
  categories: [{ id: 'c', name: 'Kumite', discipline: 'KUMITE', format: 'SINGLE_ELIMINATION', gender: 'MIXED', minAge: null, maxAge: null, minWeight: null, maxWeight: null, minGradeOrder: null, maxGradeOrder: null,
    matches: [{ id: 'm', round: 1, slot: 0, akaEntryId: 'e0', aoEntryId: 'e1', winnerEntryId: null, akaScore: null, aoScore: null, tatami: '1', scheduledTime: '10:00', durationMinutes: 5, operationStatus: 'PENDING' }] }] };
describe('live tournament desk', () => {
  it('calls the competitors and edits the reserved block', async () => {
    const operate = vi.fn().mockResolvedValue(true);
    render(<TournamentLivePanel dojoId="d" tournamentId="t" detail={detail} busy={false} onOperate={operate} onWinner={vi.fn()} onRefresh={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Llamar competidores' }));
    expect(operate).toHaveBeenCalledWith('m', { operationStatus: 'CALLED' });
    fireEvent.click(screen.getByRole('button', { name: 'Programar' }));
    fireEvent.change(screen.getByLabelText('Tatami'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar programación' }));
    await waitFor(() => expect(operate).toHaveBeenCalledWith('m', { tatami: '2', scheduledTime: '10:00', durationMinutes: 5 }));
  });
  it('does not call a bout missing a competitor', () => {
    const incomplete = structuredClone(detail); incomplete.categories[0].matches[0].aoEntryId = null;
    render(<TournamentLivePanel dojoId="d" tournamentId="t" detail={incomplete} busy={false} onOperate={vi.fn()} onWinner={vi.fn()} onRefresh={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Llamar competidores' })).toBeDisabled();
  });
});
