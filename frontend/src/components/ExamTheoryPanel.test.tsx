import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExamTheoryPanel } from './ExamTheoryPanel';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import { getStudentTheory, saveTheoryAttempt, type TheoryStudent } from '../services/examTheory.service';
import {
  loadLocalTheoryDraft,
  saveLocalTheoryDraft,
  saveTheoryWorkspace,
  setTheoryActor,
} from '../platform/theoryDraft';
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: { sub: 'adult' } }) }));
vi.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: vi.fn() }));
vi.mock('../services/examTheory.service', () => ({
  getStudentTheory: vi.fn(),
  saveTheoryAttempt: vi.fn(),
  startTheoryAttempt: vi.fn(),
}));
const data: TheoryStudent = {
  canAnswer: true,
  staff: false,
  calls: [
    {
      id: 'call',
      status: 'PENDING',
      calledAt: '2026-10-26T10:00:00Z',
      required: true,
      deadline: null,
      targetGrade: 'Amarillo',
      questionnaire: {
        title: 'Teoría',
        minimumPercent: 60,
        maxAttempts: 2,
        questions: [{ id: 'q', text: '¿Qué corresponde?', options: ['Saludar', 'Salir'] }],
      },
      attempts: [
        {
          id: 'attempt',
          number: 1,
          answers: {},
          score: null,
          passed: null,
          supervised: false,
          submittedAt: null,
          updatedAt: '2026-10-26T10:00:00.000Z',
        },
      ],
    },
  ],
};
const view = () =>
  render(
    <MemoryRouter>
      <ExamTheoryPanel dojoId="school" studentId="child" />
    </MemoryRouter>,
  );
describe('theory answers prepared offline', () => {
  beforeEach(() => {
    setTheoryActor('adult');
    vi.mocked(useNetworkStatus).mockReturnValue(true);
    vi.mocked(getStudentTheory).mockResolvedValue(data);
  });
  it('recovers local answers offline without submitting or replacing the server version', async () => {
    await saveTheoryWorkspace('adult', 'school', 'child', data);
    await saveLocalTheoryDraft('adult', 'school', 'child', 'attempt', {
      answers: { q: 0 },
      version: '2026-10-26T10:00:00.000Z',
    });
    vi.mocked(useNetworkStatus).mockReturnValue(false);
    view();
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Saludar' })).toBeChecked());
    expect(screen.getByRole('button', { name: 'Entregar y corregir' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(
      await screen.findByText('Borrador guardado en este dispositivo; aún no está enviado al servidor.'),
    ).toBeInTheDocument();
    expect(getStudentTheory).not.toHaveBeenCalled();
    expect(saveTheoryAttempt).not.toHaveBeenCalled();
  });
  it('autosaves edits locally, keeps them on a server conflict, and never submits implicitly', async () => {
    view();
    const choice = await screen.findByRole('radio', { name: 'Saludar' });
    await waitFor(() => expect(choice).toBeEnabled());
    await userEvent.click(choice);
    await waitFor(async () =>
      expect((await loadLocalTheoryDraft('adult', 'school', 'child', 'attempt'))?.answers).toEqual({ q: 0 }),
    );
    expect(saveTheoryAttempt).not.toHaveBeenCalled();
    vi.mocked(saveTheoryAttempt).mockRejectedValueOnce({
      isAxiosError: true,
      response: { status: 409, data: { message: 'El borrador cambió en otra sesión' } },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(choice).toBeChecked();
    expect(saveTheoryAttempt).toHaveBeenCalledWith(
      'school',
      'child',
      'attempt',
      { answers: { q: 0 }, expectedUpdatedAt: '2026-10-26T10:00:00.000Z' },
      false,
    );
    expect((await loadLocalTheoryDraft('adult', 'school', 'child', 'attempt'))?.answers).toEqual({ q: 0 });
  });
});
