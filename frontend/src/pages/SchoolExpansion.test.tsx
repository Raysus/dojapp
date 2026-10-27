import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import SchoolFunctionsPage from './SchoolFunctionsPage';
import FunctionsPage from './FunctionsPage';
import SchoolReportsPage from './SchoolReportsPage';
import StudentContinuityPanel from '../components/StudentContinuityPanel';
import JudgeWorkspacePage from './JudgeWorkspacePage';
import * as functions from '../services/schoolFunctions.service';
import * as records from '../services/schoolRecords.service';
vi.mock('../services/schoolFunctions.service', async () => ({
  ...(await vi.importActual('../services/schoolFunctions.service')),
  getMyFunctions: vi.fn(),
  listFunctions: vi.fn(),
  saveFunction: vi.fn(),
  revokeFunction: vi.fn(),
  getJudgeBoard: vi.fn(),
  sendJudgeResult: vi.fn(),
}));
vi.mock('../services/schoolRecords.service', () => ({
  readSchoolReport: vi.fn(),
  readStudentContinuity: vi.fn(),
  appendContinuity: vi.fn(),
  withdrawStudentPause: vi.fn(),
}));
vi.mock('../services/tournaments.service', () => ({
  listTournaments: vi
    .fn()
    .mockResolvedValue([
      { id: 'tournament', title: 'Torneo QA', hosted: true },
    ]),
}));
vi.mock('../components/tournament/RefereeDesk', () => ({
  default: ({ endpoint }: { endpoint: string }) => <p>Mesa: {endpoint}</p>,
}));
vi.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => true }));
vi.mock('../utils/eventFormat', () => ({ todayInChile: () => '2026-10-27' }));
const wrap = (
  component: React.ReactNode,
  path = '/dojos/dojo/funciones',
  route = '/dojos/:dojoId/funciones',
) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={route} element={component} />
      </Routes>
    </MemoryRouter>,
  );
const grant = {
  id: 'grant',
  user: { id: 'adult', name: 'Cuenta adulta', email: 'adult@example.invalid' },
  kind: 'AUDITOR' as const,
  tournament: null,
  tatami: null,
  startDate: '2026-10-27',
  endDate: null,
  revokedAt: null,
  version: 'version-a',
};
const continuity = {
  studentId: 'student',
  version: 'version-a',
  today: '2026-10-27',
  state: 'ACTIVE' as const,
  events: [],
  canManage: true,
};
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.mocked(functions.listFunctions).mockResolvedValue({
    owner: true,
    grants: [grant],
  });
  vi.mocked(functions.getMyFunctions).mockResolvedValue({
    requiresAgreement: false,
    assignments: [],
  });
  vi.mocked(functions.saveFunction).mockResolvedValue({});
  vi.mocked(records.readStudentContinuity).mockResolvedValue(continuity);
  vi.mocked(records.appendContinuity).mockResolvedValue({
    ...continuity,
    state: 'PAUSED',
  });
});
describe('school operations access and confirmation UI', () => {
  it('offers separate contexts to a guardian with several assignments', async () => {
    vi.mocked(functions.getMyFunctions).mockResolvedValue({
      requiresAgreement: true,
      assignments: [
        {
          id: 'a',
          dojo: { id: 'dojo', name: 'Escuela QA' },
          kind: 'AUDITOR',
          tournament: null,
          tatami: null,
          endDate: null,
        },
        {
          id: 'b',
          dojo: { id: 'other', name: 'Otra escuela' },
          kind: 'TOURNAMENT_JUDGE',
          tournament: { id: 'tournament', title: 'Torneo QA' },
          tatami: '1',
          endDate: '2026-10-28',
        },
      ],
    });
    wrap(<FunctionsPage />, '/funciones', '/funciones');
    await screen.findByText('Auditoría y contabilidad');
    expect(
      screen.getByRole('link', { name: 'Revisar acuerdo' }),
    ).toHaveAttribute('href', '/acuerdo-dojo');
    expect(
      screen.getByRole('link', { name: 'Reportes y continuidad' }),
    ).toHaveAttribute('href', '/dojos/dojo/reportes');
    expect(
      screen.getByRole('link', { name: 'Abrir mesa de arbitraje' }),
    ).toHaveAttribute('href', '/funciones/escuelas/other/torneos/tournament');
    expect(
      screen.queryByRole('link', { name: 'Funciones de la escuela' }),
    ).not.toBeInTheDocument();
  });
  it('keeps assignment controls unavailable to a coordinator', async () => {
    vi.mocked(functions.listFunctions).mockResolvedValue({
      owner: false,
      grants: [grant],
    });
    wrap(<SchoolFunctionsPage />);
    await screen.findByText('Cuenta adulta');
    expect(
      screen.queryByRole('button', { name: 'Guardar asignación' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Retirar función' }),
    ).not.toBeInTheDocument();
    expect(functions.saveFunction).not.toHaveBeenCalled();
  });
  it('sends the current version when an owner edits a function', async () => {
    wrap(<SchoolFunctionsPage />);
    await screen.findByText('Cuenta adulta');
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    fireEvent.change(screen.getByLabelText('Hasta (opcional)'), {
      target: { value: '2026-12-01' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar asignación' }));
    await waitFor(() =>
      expect(functions.saveFunction).toHaveBeenCalledWith(
        'dojo',
        expect.objectContaining({
          email: 'adult@example.invalid',
          kind: 'AUDITOR',
          endDate: '2026-12-01',
          expectedVersion: 'version-a',
          tournamentId: null,
          tatami: null,
        }),
      ),
    );
  });
  it('does not render continuity write controls for a read-only profile', async () => {
    wrap(
      <StudentContinuityPanel
        dojoId="dojo"
        studentId="student"
        name="Alumno QA"
        canManage={false}
      />,
    );
    await screen.findByText('Sin cambios de continuidad registrados.');
    expect(
      screen.queryByRole('button', { name: 'Confirmar cambio de continuidad' }),
    ).not.toBeInTheDocument();
  });
  it('sends a versioned pause without any payment fields', async () => {
    wrap(
      <StudentContinuityPanel
        dojoId="dojo"
        studentId="student"
        name="Alumno QA"
        canManage
      />,
    );
    await screen.findByText('Sin cambios de continuidad registrados.');
    fireEvent.change(screen.getByLabelText('Último día de pausa'), {
      target: { value: '2026-11-03' },
    });
    fireEvent.change(screen.getByLabelText('Motivo administrativo'), {
      target: { value: 'Pausa acordada con la familia' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirmar cambio de continuidad' }),
    );
    await waitFor(() =>
      expect(records.appendContinuity).toHaveBeenCalledWith('dojo', 'student', {
        kind: 'PAUSE',
        startDate: '2026-10-27',
        endDate: '2026-11-03',
        reason: 'Pausa acordada con la familia',
        expectedVersion: 'version-a',
        requestId: expect.any(String),
      }),
    );
    await screen.findByText(/Cambio confirmado/);
    expect(records.withdrawStudentPause).not.toHaveBeenCalled();
  });
  it('reports no records separately from absences and preserves filter dates', async () => {
    vi.mocked(records.readSchoolReport).mockResolvedValue({
      dojo: { id: 'dojo', name: 'Escuela QA' },
      from: '2026-10-01',
      until: '2026-10-27',
      canManage: false,
      slots: [{ id: 'class', name: 'Adultos' }],
      students: [
        {
          studentId: 'student',
          name: 'Alumno QA',
          state: 'ACTIVE',
          recorded: 0,
          present: 0,
          absent: 0,
          late: 0,
          justified: 0,
          excluded: 0,
          percentage: null,
        },
      ],
      attendance: [],
      events: [],
      summary: {
        students: 1,
        recorded: 0,
        present: 0,
        absent: 0,
        justified: 0,
        withoutRecords: 1,
        withdrawals: 0,
        returns: 0,
        paused: 0,
        cohortAtStart: 1,
        cohortWithdrawals: 0,
        withdrawalRate: 0,
      },
      criteria: 'Solo listas registradas.',
    });
    wrap(
      <SchoolReportsPage />,
      '/dojos/dojo/reportes',
      '/dojos/:dojoId/reportes',
    );
    await screen.findByText(/1 alumnos sin listas/);
    expect(screen.getByText('Sin datos')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Desde'), {
      target: { value: '2026-09-01' },
    });
    fireEvent.change(screen.getByLabelText('Grupo'), {
      target: { value: 'class' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Consultar informe' }));
    await waitFor(() =>
      expect(records.readSchoolReport).toHaveBeenLastCalledWith('dojo', {
        from: '2026-09-01',
        until: '2026-10-27',
        slotId: 'class',
      }),
    );
  });
  it('uses the scoped judge endpoint and confirms the winner explicitly', async () => {
    vi.mocked(functions.getJudgeBoard).mockResolvedValue({
      id: 'tournament',
      title: 'Torneo QA',
      date: '2026-10-27',
      serverTime: '2026-10-27T12:00:00Z',
      entries: [
        { id: 'a', name: 'Aka QA', screenNumber: 1 },
        { id: 'b', name: 'Ao QA', screenNumber: 2 },
      ],
      categories: [
        {
          id: 'category',
          name: 'Kumite QA',
          discipline: 'KUMITE',
          matches: [
            {
              id: 'match',
              round: 1,
              slot: 1,
              akaEntryId: 'a',
              aoEntryId: 'b',
              winnerEntryId: null,
              akaScore: null,
              aoScore: null,
              tatami: '1',
              operationStatus: 'IN_PROGRESS',
              refereeVersion: 3,
            },
          ],
        },
      ],
    });
    vi.mocked(functions.sendJudgeResult).mockResolvedValue({ received: true });
    wrap(
      <JudgeWorkspacePage />,
      '/funciones/escuelas/dojo/torneos/tournament',
      '/funciones/escuelas/:dojoId/torneos/:tournamentId',
    );
    await screen.findByRole('option', { name: /Aka QA/ });
    fireEvent.change(screen.getByLabelText('Categoría y combate'), {
      target: { value: 'match' },
    });
    await screen.findByText(
      'Mesa: /school-functions/dojos/dojo/judge/tournament/matches/match/desk',
    );
    fireEvent.change(screen.getByLabelText('Ganador'), {
      target: { value: 'a' },
    });
    fireEvent.change(screen.getByLabelText('Fundamento del resultado'), {
      target: { value: 'Decisión arbitral confirmada' },
    });
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Confirmar ganador y actualizar llave',
      }),
    );
    await waitFor(() =>
      expect(functions.sendJudgeResult).toHaveBeenCalledWith(
        'dojo',
        'tournament',
        'match',
        {
          winnerEntryId: 'a',
          expectedVersion: 3,
          note: 'Decisión arbitral confirmada',
          requestId: expect.any(String),
        },
      ),
    );
    expect(window.confirm).toHaveBeenCalled();
  });
  it('uses kata winner confirmation without the kumite scoreboard', async () => {
    vi.mocked(functions.getJudgeBoard).mockResolvedValue({
      id: 'tournament',
      title: 'Kata QA',
      date: '2026-10-27',
      serverTime: '2026-10-27T12:00:00Z',
      entries: [
        { id: 'a', name: 'Aka Kata', screenNumber: 1 },
        { id: 'b', name: 'Ao Kata', screenNumber: 2 },
      ],
      categories: [
        {
          id: 'category',
          name: 'Kata',
          discipline: 'KATA',
          matches: [
            {
              id: 'match',
              round: 1,
              slot: 1,
              akaEntryId: 'a',
              aoEntryId: 'b',
              winnerEntryId: null,
              akaScore: null,
              aoScore: null,
              operationStatus: 'IN_PROGRESS',
              refereeVersion: 0,
            },
          ],
        },
      ],
    });
    wrap(
      <JudgeWorkspacePage />,
      '/funciones/escuelas/dojo/torneos/tournament',
      '/funciones/escuelas/:dojoId/torneos/:tournamentId',
    );
    await screen.findByRole('option', { name: /Aka Kata/ });
    fireEvent.change(screen.getByLabelText('Categoría y combate'), {
      target: { value: 'match' },
    });
    await screen.findByText(
      'Confirma el ganador de kata conforme al reglamento de esta categoría.',
    );
    expect(screen.queryByText(/^Mesa:/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Ganador')).toBeInTheDocument();
  });
});
