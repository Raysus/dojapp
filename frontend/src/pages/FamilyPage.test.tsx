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
  currentVersion: "2026-10-16-family-v1",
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
      dojoId: "d1",
      dojoName: "Dojo Centro",
      participation: "PENDING_CONSENTS",
      contents: null,
      tournaments: { medals: { gold: 1, silver: 0, bronze: 0 }, results: [] },
      budo: { records: [], transfers: [] },
      enrollmentUrl: null,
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
        consents: [pending("PARTICIPATION")],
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

    expect(
      await screen.findByRole("heading", { name: "Ana Pérez" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Eres su madre · 1 oro")).toBeInTheDocument();
    expect(screen.getByText("9° kyu")).toBeInTheDocument();
    expect(screen.getByText("Llamado a examen · 8° kyu")).toBeInTheDocument();
    expect(screen.getByText("Sábado 10:00")).toBeInTheDocument();
    expect(screen.getByText(/8\/10 clases/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Revisar autorizaciones" }),
    ).toBeInTheDocument();
  });

  it('answers a consent in the name of the guardian', async () => {
    vi.mocked(guardians.getMyChildren).mockResolvedValue([child]);
    vi.mocked(guardians.signChildConsents).mockResolvedValue({
      ...child.dojos[0].consents!,
      pendingCount: 0,
      consents: [
        {
          ...pending("PARTICIPATION"),
          state: "GRANTED",
          granted: true,
          signerIsGuardian: true,
        },
      ],
    });
    renderPage('/familia?ver=firmas');

    const yes = await screen.findAllByRole('radio', { name: /Acepto/ });
    await userEvent.click(yes[0]);
    await userEvent.click(screen.getByRole('button', { name: 'Guardar como apoderado/a' }));

    expect(guardians.signChildConsents).toHaveBeenCalledWith("ana", "d1", [
      { kind: "PARTICIPATION", granted: true },
    ]);
    expect(await screen.findByText('Al día')).toBeInTheDocument();
  });

  it('switches between children', async () => {
    vi.mocked(guardians.getMyChildren).mockResolvedValue([
      child,
      { ...child, studentId: 'leo', name: 'Leo Pérez', relation: 'Padre' },
    ]);
    renderPage();

    expect(
      await screen.findByRole("heading", { name: "Ana Pérez" }),
    ).toBeInTheDocument();
    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: "Alumno" }),
      "leo",
    );
    expect(
      screen.getByRole("heading", { name: "Leo Pérez" }),
    ).toBeInTheDocument();
  });

  it('explains how to get linked when there are no children yet', async () => {
    vi.mocked(guardians.getMyChildren).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('Aún no hay alumnos vinculados')).toBeInTheDocument();
  });
});

it('allows retry after a family load fails', async () => {
  vi.mocked(guardians.getMyChildren).mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce([child]);
  renderPage('/familia?ver=firmas');
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar');
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByRole('button', { name: 'Autorizaciones de Ana' })).toBeVisible();
});

it('keeps a failed consent answer available for retry without claiming it was saved', async () => {
  vi.mocked(guardians.getMyChildren).mockResolvedValue([child]);
  vi.mocked(guardians.signChildConsents).mockRejectedValueOnce(new Error('network'));
  renderPage('/familia?ver=firmas');
  const yes = await screen.findAllByRole('radio', { name: /Acepto/ });
  await userEvent.click(yes[0]);
  await userEvent.click(screen.getByRole('button', { name: 'Guardar como apoderado/a' }));
  expect(await screen.findByText('No se pudieron guardar las respuestas.')).toBeVisible();
  expect(yes[0]).toBeChecked();
  expect(screen.getByRole('button', { name: 'Guardar como apoderado/a' })).toBeEnabled();
  expect(screen.queryByText(/Respuestas guardadas a tu nombre/)).not.toBeInTheDocument();
});
