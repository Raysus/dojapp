import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import SyncCenterShortcut from './SyncCenterShortcut';

vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: { sub: 'prof', role: 'PROFESSOR' } }) }));
describe('synchronization shortcut', () => {
  it('remains accessible in the regular attendance screen', () => {
    render(<MemoryRouter initialEntries={['/dojos/dojo/attendance']}><SyncCenterShortcut /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Centro de sincronización' })).toHaveAttribute('href', '/sincronizacion');
    expect(screen.getByRole('navigation', { name: 'Sincronización' })).not.toHaveClass('networkBanner');
  });
  it('never offers a way out of the PIN-protected tatami screen', () => {
    render(<MemoryRouter initialEntries={['/dojos/dojo/attendance?date=2026-10-15&tatami=1']}><SyncCenterShortcut /></MemoryRouter>);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});
