import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExamTheoryPanel } from './ExamTheoryPanel';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import {
  getStudentTheory,
  saveTheoryAttempt,
  startTheoryAttempt,
  type TheoryStudent,
} from '../services/examTheory.service';
import {
  loadLocalTheoryDraft,
  saveLocalTheoryDraft,
  saveTheoryWorkspace,
  setTheoryActor,
} from '../platform/theoryDraft';
const auth = vi.hoisted(() => ({ user: { sub: 'adult' } as { sub: string } | null }));
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }));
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
    auth.user = { sub: 'adult' };
    setTheoryActor(null);
    setTheoryActor('adult');
    vi.mocked(saveTheoryAttempt).mockReset();
    vi.mocked(startTheoryAttempt).mockReset();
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
  it('requires an authenticated account and hides optional theory when the school does not require it', async () => {
    auth.user = null;
    const rendered = view();
    expect(screen.queryByRole('heading', { name: 'Evaluación teórica' })).not.toBeInTheDocument();
    rendered.unmount();
    auth.user = { sub: 'adult' };
    vi.mocked(getStudentTheory).mockResolvedValue({ canAnswer: true, staff: false, calls: [] });
    view();
    await waitFor(() => expect(getStudentTheory).toHaveBeenCalled());
  });
  it.each(['passed', 'expired', 'supervised', 'minor', 'missing', 'exhausted'] as const)(
    'explains why a %s attempt cannot be edited',
    async (reason) => {
      const next = structuredClone(data),
        call = next.calls[0];
      if (reason === 'passed') {
        call.attempts[0].passed = true;
        call.attempts[0].submittedAt = '2026-10-26T10:01:00Z';
      }
      if (reason === 'expired') call.deadline = new Date(Date.now() - 1000).toISOString();
      if (reason === 'supervised') call.attempts[0].supervised = true;
      if (reason === 'minor') next.canAnswer = false;
      if (reason === 'missing') call.questionnaire = null;
      if (reason === 'exhausted') {
        call.attempts[0].submittedAt = '2026-10-26T10:01:00Z';
        call.questionnaire!.maxAttempts = 1;
      }
      vi.mocked(getStudentTheory).mockResolvedValue(next);
      view();
      const messages = {
        passed: 'Teoría aprobada. El profesor puede continuar con el resultado práctico.',
        expired: 'El plazo terminó. Consulta al profesor para una nueva convocatoria.',
        supervised: 'Hay un intento supervisado abierto. Debe completarse con el instructor.',
        minor:
          'El apoderado debe abrir la evaluación desde su cuenta, o el alumno puede rendirla con un instructor en el dojo.',
        missing: 'No se pudo recuperar el cuestionario de esta convocatoria. Consulta al profesor.',
        exhausted:
          'Se agotaron los intentos. Consulta al profesor para reforzar los contenidos y revisar una nueva convocatoria.',
      };
      expect(await screen.findByText(messages[reason])).toBeInTheDocument();
      expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    },
  );
  it.each([false, true])('starts an online attempt explicitly (staff=%s)', async (staff) => {
    const empty = structuredClone(data);
    empty.staff = staff;
    empty.calls[0].attempts = [];
    vi.mocked(getStudentTheory)
      .mockResolvedValueOnce(empty)
      .mockResolvedValue({ ...data, staff });
    vi.mocked(startTheoryAttempt).mockResolvedValue({ attemptId: 'attempt' });
    view();
    await userEvent.click(
      await screen.findByRole('button', { name: staff ? 'Abrir intento supervisado' : 'Comenzar evaluación' }),
    );
    expect(startTheoryAttempt).toHaveBeenCalledWith('school', 'child', 'call');
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Saludar' })).toBeEnabled());
  });
  it('shows a refused start without opening or answering an attempt', async () => {
    const empty = structuredClone(data);
    empty.calls[0].attempts = [];
    vi.mocked(getStudentTheory).mockResolvedValue(empty);
    vi.mocked(startTheoryAttempt).mockRejectedValue({
      isAxiosError: true,
      response: { data: { message: 'La convocatoria cerró' } },
    });
    view();
    await userEvent.click(await screen.findByRole('button', { name: 'Comenzar evaluación' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('La convocatoria cerró');
    expect(saveTheoryAttempt).not.toHaveBeenCalled();
  });
  it('saves a server draft, removes the local copy and uses the acknowledged version for later edits', async () => {
    vi.mocked(saveTheoryAttempt).mockResolvedValue({
      submitted: false,
      updatedAt: '2026-10-26T10:01:00.000Z',
      score: null,
      passed: null,
    });
    view();
    const first = await screen.findByRole('radio', { name: 'Saludar' });
    await waitFor(() => expect(first).toBeEnabled());
    await userEvent.click(first);
    await userEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(
      await screen.findByText('Borrador guardado. Puedes continuar este intento más adelante desde tu cuenta.'),
    ).toBeInTheDocument();
    expect(await loadLocalTheoryDraft('adult', 'school', 'child', 'attempt')).toBeNull();
    await userEvent.click(screen.getByRole('radio', { name: 'Salir' }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(saveTheoryAttempt).toHaveBeenLastCalledWith(
      'school',
      'child',
      'attempt',
      { answers: { q: 1 }, expectedUpdatedAt: '2026-10-26T10:01:00.000Z' },
      false,
    );
  });
  it.each([true, false])(
    'submits only through the explicit submit button and displays the result (passed=%s)',
    async (passed) => {
      const submitted = structuredClone(data);
      submitted.calls[0].attempts[0] = {
        ...submitted.calls[0].attempts[0],
        answers: { q: 0 },
        submittedAt: '2026-10-26T10:02:00Z',
        score: passed ? 100 : 0,
        passed,
      };
      vi.mocked(getStudentTheory).mockResolvedValueOnce(data).mockResolvedValue(submitted);
      vi.mocked(saveTheoryAttempt).mockResolvedValue({ submitted: true, score: passed ? 100 : 0, passed });
      view();
      const choice = await screen.findByRole('radio', { name: 'Saludar' });
      await waitFor(() => expect(choice).toBeEnabled());
      await userEvent.click(choice);
      expect(saveTheoryAttempt).not.toHaveBeenCalled();
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      await userEvent.click(screen.getByRole('button', { name: 'Entregar y corregir' }));
      expect(saveTheoryAttempt).toHaveBeenCalledWith(
        'school',
        'child',
        'attempt',
        { answers: { q: 0 }, expectedUpdatedAt: '2026-10-26T10:00:00.000Z' },
        true,
      );
      expect(
        await screen.findByText(new RegExp(passed ? 'Evaluación entregada: 100%' : 'Evaluación entregada: 0%')),
      ).toBeInTheDocument();
    },
  );
  it('keeps local answers on refresh and requires explicit confirmation to replace them with the newer server version', async () => {
    const newer = structuredClone(data);
    newer.calls[0].attempts[0].updatedAt = '2026-10-26T10:02:00.000Z';
    newer.calls[0].attempts[0].answers = { q: 1 };
    vi.mocked(getStudentTheory).mockResolvedValueOnce(data).mockResolvedValue(newer);
    vi.mocked(saveTheoryAttempt).mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { message: 'Otra sesión guardó respuestas' } },
    });
    view();
    const choice = await screen.findByRole('radio', { name: 'Saludar' });
    await waitFor(() => expect(choice).toBeEnabled());
    await userEvent.click(choice);
    await userEvent.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Actualizar' }));
    const replace = await screen.findByRole('button', {
      name: 'Cargar respuestas guardadas y descartar cambios locales',
    });
    expect(choice).toBeChecked();
    await userEvent.click(replace);
    expect(screen.getByRole('radio', { name: 'Salir' })).toBeChecked();
    await waitFor(async () => expect(await loadLocalTheoryDraft('adult', 'school', 'child', 'attempt')).toBeNull());
  });
  it('displays prior results while hiding their question text', async () => {
    const prior = structuredClone(data);
    prior.calls[0].status = 'FAILED';
    prior.calls[0].targetGrade = null;
    prior.calls[0].attempts[0] = {
      ...prior.calls[0].attempts[0],
      submittedAt: '2026-10-26T10:00:00Z',
      score: 50,
      passed: false,
      supervised: true,
    };
    vi.mocked(getStudentTheory).mockResolvedValue(prior);
    view();
    await userEvent.click(await screen.findByText('Evaluaciones anteriores (últimas 30 convocatorias)'));
    expect(screen.getByText(/Intento 1: 50%/)).toHaveTextContent('Supervisado');
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });
});
