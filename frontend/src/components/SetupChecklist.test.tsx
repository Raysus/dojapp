import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import SetupChecklist, { SchoolSetupEntry } from './SetupChecklist';
import { getSchoolSetup, type SchoolSetup } from '../services/dojoSetup.service';
vi.mock('../services/dojoSetup.service', () => ({ getSchoolSetup: vi.fn() }));
const configured = { version: 2, step: 5, detailsReviewed: true, classes: [{ id: 'c' }], plan: { name: 'Sin mensualidad', amountCents: 0 }, studentApproach: 'LATER', students: 0, completedAt: '2026-10-30', ready: true } as SchoolSetup;
describe('school setup checklist', () => {
  it('counts essential preparation without requiring pupils or optional tools', async () => {
    vi.mocked(getSchoolSetup).mockResolvedValue(configured);
    render(<MemoryRouter><SetupChecklist dojoId="d1" /></MemoryRouter>);
    expect(await screen.findByText('5 de 5 pasos completados')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Revisar configuración' })).toHaveAttribute('href', '/dojos/d1/configuracion');
    expect(screen.getByText(/antes de tener alumnos/)).toBeInTheDocument();
  });
  it('keeps a permanent home entry after finishing', async () => {
    vi.mocked(getSchoolSetup).mockResolvedValue(configured);
    render(<MemoryRouter><SchoolSetupEntry dojoId="d1" /></MemoryRouter>);
    expect(await screen.findByRole('link', { name: /Configuración de la escuela/ })).toHaveAttribute('href', '/dojos/d1/configuracion');
  });
  it('does not present failed queries as completed', async () => {
    vi.mocked(getSchoolSetup).mockRejectedValue(new Error('offline'));
    render(<MemoryRouter><SetupChecklist dojoId="d1" /></MemoryRouter>);
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo comprobar');
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });
});
