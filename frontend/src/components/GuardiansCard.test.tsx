import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import GuardiansCard from './GuardiansCard';
import * as guardians from '../services/guardians.service';

vi.mock('../services/guardians.service', () => ({
  listGuardians: vi.fn(),
  addGuardian: vi.fn(),
  removeGuardian: vi.fn(),
  sendGuardianLink: vi.fn(),
}));

const carla = {
  id: 'l1',
  name: 'Carla Pérez',
  email: 'carla@demo.cl',
  relation: 'Madre',
  signedIn: false,
  paymentResponsible: true,
};

describe('GuardiansCard', () => {
  beforeEach(() => vi.clearAllMocks());

  it('links a guardian and tells the sensei the invitation went out', async () => {
    vi.mocked(guardians.listGuardians).mockResolvedValue([]);
    vi.mocked(guardians.addGuardian).mockResolvedValue({ guardians: [carla], invitation: 'sent' });
    render(<GuardiansCard dojoId="d1" studentId="ana" studentName="Ana" />);

    await userEvent.click(await screen.findByRole('button', { name: '+ Apoderado/a' }));
    await userEvent.type(screen.getByLabelText('Nombre'), 'Carla Pérez');
    await userEvent.type(screen.getByLabelText('Correo'), 'carla@demo.cl');
    await userEvent.type(screen.getByLabelText('Relación'), 'Madre');
    await userEvent.click(screen.getByRole('button', { name: 'Vincular' }));

    expect(guardians.addGuardian).toHaveBeenCalledWith('d1', 'ana', {
      name: 'Carla Pérez',
      email: 'carla@demo.cl',
      relation: 'Madre',
      password: undefined,
    });
    expect(await screen.findByText(/Le enviamos un correo/)).toBeInTheDocument();
    expect(screen.getByText('Carla Pérez')).toBeInTheDocument();
    expect(screen.getByText(/aún no entra/)).toBeInTheDocument();
  });

  it('resends the invitation to someone who never signed in', async () => {
    vi.mocked(guardians.listGuardians).mockResolvedValue([carla]);
    vi.mocked(guardians.sendGuardianLink).mockResolvedValue({ ok: true, kind: 'invite', email: 'carla@demo.cl' });
    render(<GuardiansCard dojoId="d1" studentId="ana" />);

    await userEvent.click(await screen.findByRole('button', { name: 'Reenviar invitación' }));

    expect(guardians.sendGuardianLink).toHaveBeenCalledWith('d1', 'ana', 'l1');
    expect(await screen.findByText('Invitación reenviada a carla@demo.cl.')).toBeInTheDocument();
  });
});
