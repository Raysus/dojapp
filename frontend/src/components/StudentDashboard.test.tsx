import { describe, expect, it, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import StudentDashboard from './StudentDashboard';
import { renderWithProviders } from '../test/test-utils';

vi.mock('../services/students.service', () => ({
  getMyContents: vi.fn(),
  getMyStats: vi.fn(),
  getMyUpcomingEvents: vi.fn(),
}));

vi.mock('../services/users.service', () => ({
  getMyProfile: vi.fn(),
}));

vi.mock('../services/schedule.service', () => ({
  getMySchedule: vi.fn().mockResolvedValue([]),
}));

vi.mock('../services/consents.service', async importOriginal => ({
  ...await importOriginal<typeof import('../services/consents.service')>(),
  getMyConsents: vi.fn().mockResolvedValue([]),
}));

vi.mock('../services/fees.service', async importOriginal => ({
  ...await importOriginal<typeof import('../services/fees.service')>(),
  getMyFees: vi.fn().mockResolvedValue([]),
}));

vi.mock('../services/tournaments.service', () => ({
  getMyTournaments: vi
    .fn()
    .mockResolvedValue({ medals: { gold: 0, silver: 0, bronze: 0 }, results: [] }),
}));

vi.mock('../services/budo.service', () => ({
  getMyBudo: vi.fn().mockResolvedValue({ records: [], transfers: [] }),
}));

import { getMyContents, getMyStats, getMyUpcomingEvents } from '../services/students.service';
import { getMyProfile } from '../services/users.service';

describe('StudentDashboard', () => {
  beforeEach(() => {
    vi.mocked(getMyContents).mockReset();
    vi.mocked(getMyStats).mockReset();
    vi.mocked(getMyUpcomingEvents).mockReset();
    vi.mocked(getMyUpcomingEvents).mockResolvedValue([]);
    vi.mocked(getMyProfile).mockReset();
    vi.mocked(getMyProfile).mockResolvedValue({
      id: 'u1',
      email: 'alumno@dojo.cl',
      name: 'Alumno',
      role: 'STUDENT',
      createdAt: new Date().toISOString(),
      dojos: [],
    });
  });

  it('renders empty state when student has no contents', async () => {
    vi.mocked(getMyContents).mockResolvedValueOnce([]);
    vi.mocked(getMyStats).mockResolvedValueOnce([]);

    renderWithProviders(<StudentDashboard />);

    expect(await screen.findByText('Sin escuela asignada')).toBeInTheDocument();
    expect(screen.getByText('Completar mis datos')).toBeInTheDocument();
  });

  it('renders dojo stats and content list', async () => {
    vi.mocked(getMyContents).mockResolvedValueOnce([
      {
        dojoId: 'dojo-1',
        dojoName: 'Dojo Central',
        grade: 'Cinturón Blanco',
        contents: [
          {
            id: 'content-1',
            title: 'Kihon Básico',
            type: 'VIDEO',
            url: null,
            body: null,
            createdAt: new Date().toISOString(),
            gradeId: 'grade-1',
            completed: false,
          },
        ],
      },
    ]);
    vi.mocked(getMyStats).mockResolvedValueOnce([
      {
        dojoId: 'dojo-1',
        dojoName: 'Dojo Central',
        grade: 'Cinturón Blanco',
        progress: { completed: 1, total: 3, percentage: 33 },
        attendance: { attendedClasses: 4, totalClasses: 5, percentage: 80 },
        examCall: { called: false, calledAt: null, targetGrade: null, notes: null },
      },
    ]);

    renderWithProviders(<StudentDashboard />, { route: '/student' });

    expect(await screen.findByText('Dojo Central')).toBeInTheDocument();
    expect(screen.getByText('Hola, Alumno')).toBeInTheDocument();
    expect(screen.getByText('Kihon Básico')).toBeInTheDocument();
    expect(screen.getByText('80%')).toBeInTheDocument();
    expect(screen.getByText('Video')).toBeInTheDocument();
    expect(screen.queryByText(/completados/i)).not.toBeInTheDocument();
    expect(screen.queryByText('33%')).not.toBeInTheDocument();

    await userEvent.click(screen.getByText('Kihon Básico'));
  });

  it('shows attendance detail in the progress section', async () => {
    vi.mocked(getMyContents).mockResolvedValueOnce([
      { dojoId: 'dojo-1', dojoName: 'Dojo Central', grade: 'Cinturón Blanco', contents: [] },
    ]);
    vi.mocked(getMyStats).mockResolvedValueOnce([
      {
        dojoId: 'dojo-1',
        dojoName: 'Dojo Central',
        grade: 'Cinturón Blanco',
        progress: { completed: 0, total: 0, percentage: 0 },
        attendance: { attendedClasses: 4, totalClasses: 5, percentage: 80 },
        examCall: { called: false, calledAt: null, targetGrade: null, notes: null },
      },
    ]);

    renderWithProviders(<StudentDashboard />, { route: '/student/progreso' });

    expect(await screen.findByText(/4\/5 clases/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Cinturón Blanco' })).toBeInTheDocument();
  });

  it('shows exam call notice when student is called', async () => {
    vi.mocked(getMyContents).mockResolvedValueOnce([
      {
        dojoId: 'dojo-1',
        dojoName: 'Dojo Central',
        grade: 'Cinturón Blanco',
        contents: [],
      },
    ]);
    vi.mocked(getMyStats).mockResolvedValueOnce([
      {
        dojoId: 'dojo-1',
        dojoName: 'Dojo Central',
        grade: 'Cinturón Blanco',
        progress: { completed: 0, total: 0, percentage: 0 },
        attendance: { attendedClasses: 0, totalClasses: 0, percentage: 0 },
        examCall: {
          called: true,
          calledAt: new Date().toISOString(),
          targetGrade: 'Cinturón Amarillo',
          notes: null,
        },
      },
    ]);

    renderWithProviders(<StudentDashboard />, { route: '/student' });

    expect(await screen.findByText(/Estás llamado a examen/)).toBeInTheDocument();
    expect(screen.getAllByText(/Cinturón Amarillo/).length).toBeGreaterThan(0);
  });

  it('opens the classes section from the old events link', async () => {
    vi.mocked(getMyContents).mockResolvedValueOnce([
      {
        dojoId: 'dojo-1',
        dojoName: 'Dojo Central',
        grade: 'Cinturón Blanco',
        contents: [],
      },
    ]);
    vi.mocked(getMyStats).mockResolvedValueOnce([]);
    vi.mocked(getMyUpcomingEvents).mockResolvedValueOnce([
      {
        dojoId: 'dojo-1',
        dojoName: 'Dojo Central',
        events: [
          {
            id: 'evt-1',
            dojoId: 'dojo-1',
            title: 'Examen de kyu',
            body: 'Llevar gi limpio.',
            date: '2026-10-04',
            time: '10:00',
            place: 'Dojo Central',
          },
        ],
      },
    ]);

    renderWithProviders(<StudentDashboard />, { route: '/student#eventos' });

    expect(await screen.findByText('Próximos eventos')).toBeInTheDocument();
    expect(screen.getByText('Examen de kyu')).toBeInTheDocument();
    expect(screen.getByText(/10:00/)).toBeInTheDocument();
    expect(screen.getByText('Llevar gi limpio.')).toBeInTheDocument();
  });
});
