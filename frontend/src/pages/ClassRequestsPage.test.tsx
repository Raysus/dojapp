import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import ClassRequestsPage from './ClassRequestsPage';
import { saveClassRequestTargets } from '../platform/classRequestsOffline';
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: { sub: 'parent', role: 'GUARDIAN' } }) }));
vi.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => false }));
vi.mock('../services/guardians.service', () => ({ getMyChildren: vi.fn() }));
describe('dedicated offline notice screen', () => {
  it('reopens saved targets without depending on the family dashboard', async () => {
    await saveClassRequestTargets('parent', [{ dojoId: 'd1', dojoName: 'Dojo', studentId: 's1', name: 'Ana', slots: [] }, { dojoId: 'd1', dojoName: 'Dojo', studentId: 's2', name: 'Beto', slots: [] }], '2026-10-15T18:00:00Z');
    render(<MemoryRouter><ClassRequestsPage /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'Ana · Dojo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar aviso sin conexión' })).toBeEnabled();
    fireEvent.change(screen.getByLabelText('Alumno y escuela'), { target: { value: 'd1:s2' } });
    expect(screen.getByRole('heading', { name: 'Beto · Dojo' })).toBeInTheDocument();
    expect(screen.getByText(/Pantalla preparada para abrir sin conexión/)).toBeInTheDocument();
  });
});
