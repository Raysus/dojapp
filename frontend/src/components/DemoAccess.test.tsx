import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { DemoButton } from './DemoAccess';
import { renderWithProviders } from '../test/test-utils';

vi.mock('../services/auth.service', async importOriginal => ({
  ...(await importOriginal<typeof import('../services/auth.service')>()),
  demoSessionRequest: vi.fn(),
}));

import { demoSessionRequest } from '../services/auth.service';

describe('DemoButton', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(demoSessionRequest).mockReset();
    vi.mocked(demoSessionRequest).mockRejectedValue(new Error('offline'));
  });

  it('asks who is visiting before opening the demo', async () => {
    renderWithProviders(<DemoButton />);
    fireEvent.click(screen.getByRole('button', { name: 'Ver demo' }));

    fireEvent.click(screen.getByRole('button', { name: /entrar como profesor/i }));
    expect(demoSessionRequest).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: ' Ana Pérez ' } });
    fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'ana@dojo.cl' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /política de privacidad/i }));
    fireEvent.click(screen.getByRole('button', { name: /entrar como alumno/i }));

    await waitFor(() =>
      expect(demoSessionRequest).toHaveBeenCalledWith('alumno', {
        name: 'Ana Pérez',
        email: 'ana@dojo.cl',
        dojoName: undefined,
        privacyOk: true,
        contactOk: false,
      }),
    );
  });

  it('skips the form for someone who already filled it on this device', () => {
    localStorage.setItem(
      'dojirapp.demoVisitor',
      JSON.stringify({ name: 'Ana Pérez', email: 'ana@dojo.cl', contactOk: true }),
    );
    renderWithProviders(<DemoButton />);
    fireEvent.click(screen.getByRole('button', { name: 'Ver demo' }));

    expect(screen.getByText(/entras como/i)).toHaveTextContent('Ana Pérez (ana@dojo.cl)');
    expect(screen.queryByLabelText('Correo')).not.toBeInTheDocument();
  });
});
