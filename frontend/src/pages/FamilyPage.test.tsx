import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FamilyPage from './FamilyPage';
import * as guardians from '../services/guardians.service';
import type { CurrentConsent } from '../services/consents.service';

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: { sub: 'mom', role: 'GUARDIAN', email: 'carla@demo.cl' } }),
}));

vi.mock('../services/guardians.service', () => ({
  getMyChildren: vi.fn(),
  signChildConsents: vi.fn(),
}));

const pending = (kind: CurrentConsent['kind']): CurrentConsent => ({
  kind,
  state: 'PENDING',
  granted: null,
  version: null,
  currentVersion: '2026-09-28',
  decidedAt: null,
  source: null,
  signerName: null,
  signerIsGuardian: false,
});

const child: guardians.Child = {
  studentId: 'ana',
  name: 'Ana Pérez',
  relation: 'Madre',
  medals: { gold: 1, silver: 0, bronze: 0 },
  dojos: [
    {
      dojoId: 'd1',
      dojoName: 'Dojo Centro',
      fee: null,
      stats: {
        dojoId: 'd1',
        dojoName: 'Dojo Centro',
        grade: '9° kyu',
        progress: { completed: 0, total: 0, percentage: 0 },
        attendance: { attendedClasses: 8, totalClasses: 10, percentage: 80 },
        examCall: { called: true, targetGrade: '8° kyu', notes: 'Sábado 10:00' },
        stripes: { count: 1, max: 3 },
      },
      schedule: null,
      events: [],
      consents: {
        dojoId: 'd1',
        dojoName: 'Dojo Centro',
        pendingCount: 1,
        consents: [pending('IMAGE_INTERNAL')],
      },
    },
  ],
};

function renderPage(route = '/familia') {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <FamilyPage />
    </MemoryRouter>,
  );
}

describe('FamilyPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows how each child is doing', async () => {
    vi.mocked(guardians.getMyChildren).mockResolvedValue([child]);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Ana Pérez' })).toBeInTheDocument();
    expect(screen.getByText('Eres su madre · 1 oro')).toBeInTheDocument();
    expect(screen.getByText('9° kyu')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Ana rinde examen a 8° kyu');
    expect(screen.getByRole('status')).toHaveTextContent('Sábado 10:00');
    expect(screen.getByText(/8\/10 clases/)).toBeInTheDocument();
    expect(screen.getByText('1 por responder')).toBeInTheDocument();
  });

  it('answers a consent in the name of the guardian', async () => {
    vi.mocked(guardians.getMyChildren).mockResolvedValue([child]);
    vi.mocked(guardians.signChildConsents).mockResolvedValue({
      ...child.dojos[0].consents!,
      pendingCount: 0,
      consents: [{ ...pending('IMAGE_INTERNAL'), state: 'GRANTED', granted: true, signerIsGuardian: true }],
    });
    renderPage('/familia?ver=firmas');

    const yes = await screen.findAllByRole('radio', { name: /Acepto/ });
    await userEvent.click(yes[0]);
    await userEvent.click(screen.getByRole('button', { name: 'Guardar como apoderado/a' }));

    expect(guardians.signChildConsents).toHaveBeenCalledWith('ana', 'd1', [
      { kind: 'IMAGE_INTERNAL', granted: true },
    ]);
    expect(await screen.findByText('Al día')).toBeInTheDocument();
  });

  it('switches between children', async () => {
    vi.mocked(guardians.getMyChildren).mockResolvedValue([
      child,
      { ...child, studentId: 'leo', name: 'Leo Pérez', relation: 'Padre' },
    ]);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Ana Pérez' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /Leo/ }));
    expect(screen.getByRole('heading', { name: 'Leo Pérez' })).toBeInTheDocument();
  });

  it('explains how to get linked when there are no children yet', async () => {
    vi.mocked(guardians.getMyChildren).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('Aún no hay alumnos vinculados')).toBeInTheDocument();
  });
});
