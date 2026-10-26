import { describe, expect, it, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Login from './Login';
import { makeJwt, renderWithProviders } from '../test/test-utils';

const navigateMock = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

vi.mock('../services/auth.service', () => ({
  loginRequest: vi.fn(),
  loginMfaRequest: vi.fn(),
  isMfaChallenge: (res: { mfa_required?: boolean }) => res.mfa_required === true,
}));

import { loginMfaRequest, loginRequest } from '../services/auth.service';

describe('Login', () => {
  beforeEach(() => {
    navigateMock.mockReset();
    vi.mocked(loginRequest).mockReset();
    vi.mocked(loginMfaRequest).mockReset();
  });

  it('asks for the authenticator code when the account has two-step verification', async () => {
    vi.mocked(loginRequest).mockResolvedValueOnce({ mfa_required: true, mfa_token: 'tok-mfa-123' });
    vi.mocked(loginMfaRequest).mockResolvedValueOnce({
      access_token: makeJwt({ sub: '9', email: 'admin@dojo.cl', role: 'ADMIN', type: 'access' }),
      refresh_token: makeJwt({ sub: '9', email: 'admin@dojo.cl', role: 'ADMIN', type: 'refresh' }),
    });

    renderWithProviders(<Login />);

    await userEvent.type(await screen.findByLabelText('Email'), 'admin@dojo.cl');
    await userEvent.type(screen.getByLabelText('Contraseña'), 'secreto123');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await userEvent.type(await screen.findByLabelText('Código'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Verificar' }));

    await waitFor(() => {
      expect(loginMfaRequest).toHaveBeenCalledWith('tok-mfa-123', '123456');
      expect(navigateMock).toHaveBeenCalledWith('/admin', { replace: true });
    });
  });

  it('shows validation error message on failed login', async () => {
    vi.mocked(loginRequest).mockRejectedValueOnce(new Error('Network Error'));

    renderWithProviders(<Login />);

    await userEvent.type(await screen.findByLabelText('Email'), 'alumno@dojo.cl');
    await userEvent.type(screen.getByLabelText('Contraseña'), 'wrongpass');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/No se pudo conectar con el servidor/i);
  });

  it('redirects student after successful login', async () => {
    vi.mocked(loginRequest).mockResolvedValueOnce({
      access_token: makeJwt({ sub: '1', email: 'alumno@dojo.cl', role: 'STUDENT', type: 'access' }),
      refresh_token: makeJwt({ sub: '1', email: 'alumno@dojo.cl', role: 'STUDENT', type: 'refresh' }),
    });

    renderWithProviders(<Login />);

    await userEvent.type(await screen.findByLabelText('Email'), 'alumno@dojo.cl');
    await userEvent.type(screen.getByLabelText('Contraseña'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await waitFor(() => {
      expect(navigateMock).toHaveBeenCalledWith('/student', { replace: true });
    });
  });
});
