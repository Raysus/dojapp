import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import SetupChecklist from './SetupChecklist';
import * as setupService from '../services/dojoSetup.service';

vi.mock('../services/enrollment.service', () => ({ getEnrollmentSettings: vi.fn().mockResolvedValue({ open: false, url: null }) }));
vi.mock('../services/consents.service', () => ({ getDojoConsents: vi.fn().mockResolvedValue({ students: [] }) }));

vi.mock('../services/dojoSetup.service', () => ({
  getDojoSetup: vi.fn(),
}));

function renderChecklist() {
  return render(
    <MemoryRouter>
      <SetupChecklist dojoId="d1" />
    </MemoryRouter>,
  );
}

describe('SetupChecklist', () => {
  it('lists what a new school still has to set up', async () => {
    vi.mocked(setupService.getDojoSetup).mockResolvedValue({
      schedule: true,
      fees: false,
      students: false,
      page: false,
      onlinePayments: false,
    });
    renderChecklist();

    expect(await screen.findByText('Pon en marcha tu escuela')).toBeInTheDocument();
    expect(await screen.findByText('1 de 7 pasos completados')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver todos los pasos' }));
    expect(screen.getByRole('link', { name: /Configura el horario/ })).toHaveTextContent('Listo');
    expect(screen.getByRole('link', { name: /Agrega a tu primer alumno/ })).toHaveAttribute(
      'href',
      '/professor/dojos/d1/alumnos',
    );
    expect(screen.getByRole('link', { name: /Publica la página/ })).toHaveAttribute(
      'href',
      '/dojos/d1/pagina',
    );
  });

  it('leaves out online payments when they are off', async () => {
    vi.mocked(setupService.getDojoSetup).mockResolvedValue({
      schedule: false,
      fees: false,
      students: false,
      page: false,
      onlinePayments: null,
    });
    renderChecklist();

    expect(await screen.findByText('0 de 6 pasos completados')).toBeInTheDocument();
    expect(screen.queryByText(/Mercado Pago/)).not.toBeInTheDocument();
  });

  it('keeps the completed configuration available with optional steps', async () => {
    vi.mocked(setupService.getDojoSetup).mockResolvedValue({
      schedule: true,
      fees: true,
      students: true,
      page: true,
      onlinePayments: false,
    });
    renderChecklist();

    await vi.waitFor(() => expect(setupService.getDojoSetup).toHaveBeenCalled());
    await Promise.resolve();
    expect(await screen.findByText('Configuración de tu escuela')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Abre y comparte las inscripciones/ })).toBeInTheDocument();
  });
});
