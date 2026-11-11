import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from '../auth/AuthContext';
import AuthGuard from '../guards/AuthGuard';
import Login from './Login';
import { makeJwt } from '../test/test-utils';
import { loginRequest, loginMfaRequest } from '../services/auth.service';
vi.mock('../services/auth.service', () => ({
  loginRequest: vi.fn(),
  loginMfaRequest: vi.fn(),
  isMfaChallenge: (v: { mfa_required?: boolean }) => v.mfa_required === true,
}));
const qr = `/avisos#checkin=${'a'.repeat(43)}&dojo=10000000-0000-4000-8000-000000000001`;
function Destination() {
  const loc = useLocation();
  return <output>{loc.pathname + loc.hash}</output>;
}
function view(route: string | { pathname: string; state: unknown } = qr) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[route]}>
        <Routes>
          <Route
            path="/avisos"
            element={
              <AuthGuard>
                <Destination />
              </AuthGuard>
            }
          />
          <Route path="/login" element={<Login />} />
          <Route path="/familia" element={<Destination />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}
const tokens = {
  access_token: makeJwt({
    sub: 'adult',
    email: 'adult@qa.invalid',
    role: 'GUARDIAN',
  }),
  refresh_token: 'refresh-fixture',
};
async function credentials() {
  await userEvent.type(await screen.findByLabelText('Email'), 'adult@qa.invalid');
  await userEvent.type(screen.getByLabelText('Contraseña'), 'test-password');
  await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
}
describe('QR protected navigation through login', () => {
  beforeEach(() => {
    vi.mocked(loginRequest).mockReset().mockResolvedValue(tokens);
    vi.mocked(loginMfaRequest).mockReset().mockResolvedValue(tokens);
  });
  it('returns to the same QR after login without submitting arrival automatically', async () => {
    view();
    await credentials();
    expect(await screen.findByText(qr)).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBe(tokens.access_token);
    expect(Object.keys(localStorage).some((key) => key.includes('checkin'))).toBe(false);
  });
  it('retains the QR through an MFA challenge and a wrong code', async () => {
    vi.mocked(loginRequest).mockResolvedValueOnce({
      mfa_required: true,
      mfa_token: 'challenge',
    });
    vi.mocked(loginMfaRequest)
      .mockRejectedValueOnce({
        isAxiosError: true,
        response: { data: { message: 'Código incorrecto' } },
      })
      .mockResolvedValueOnce(tokens);
    view();
    await credentials();
    await userEvent.type(await screen.findByLabelText('Código'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Verificar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Código incorrecto');
    await userEvent.click(screen.getByRole('button', { name: 'Verificar' }));
    expect(await screen.findByText(qr)).toBeInTheDocument();
  });
  it('retains the QR when password authentication must be retried', async () => {
    vi.mocked(loginRequest).mockRejectedValueOnce(new Error('invalid'));
    view();
    await credentials();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText(qr)).toBeInTheDocument();
  });
  it('rejects injected redirect state and uses the normal role home', async () => {
    view({
      pathname: '/login',
      state: { returnTo: 'https://example.test/dojos/10000000-0000-4000-8000-000000000001/inscripciones' },
    });
    await credentials();
    await waitFor(() => expect(screen.getByText('/familia')).toBeInTheDocument());
  });
  it('keeps the QR when MFA expires and password authentication must restart', async () => {
    vi.mocked(loginRequest)
      .mockResolvedValueOnce({ mfa_required: true, mfa_token: 'old-challenge' })
      .mockResolvedValueOnce({
        mfa_required: true,
        mfa_token: 'new-challenge',
      });
    vi.mocked(loginMfaRequest)
      .mockRejectedValueOnce({
        isAxiosError: true,
        response: { data: { message: 'El código expiró' } },
      })
      .mockResolvedValueOnce(tokens);
    view();
    await credentials();
    await userEvent.type(await screen.findByLabelText('Código'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Verificar' }));
    await userEvent.type(await screen.findByLabelText('Contraseña'), 'test-password');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    await userEvent.type(await screen.findByLabelText('Código'), '654321');
    await userEvent.click(screen.getByRole('button', { name: 'Verificar' }));
    expect(await screen.findByText(qr)).toBeInTheDocument();
    expect(loginMfaRequest).toHaveBeenLastCalledWith('new-challenge', '654321');
  });
  it('allows cancelling the MFA prompt and retrying without losing the QR', async () => {
    vi.mocked(loginRequest)
      .mockResolvedValueOnce({ mfa_required: true, mfa_token: 'challenge' })
      .mockResolvedValueOnce(tokens);
    view();
    await credentials();
    await userEvent.click(await screen.findByRole('button', { name: 'Volver' }));
    expect(screen.getByLabelText('Contraseña')).toHaveValue('');
    await userEvent.type(screen.getByLabelText('Contraseña'), 'test-password');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText(qr)).toBeInTheDocument();
    expect(loginMfaRequest).not.toHaveBeenCalled();
  });
  it('does not navigate or consume the return state for an invalid access token', async () => {
    vi.mocked(loginRequest).mockResolvedValueOnce({
      access_token: 'invalid',
      refresh_token: 'invalid',
    });
    view();
    await credentials();
    expect(await screen.findByRole('alert')).toHaveTextContent('Error al iniciar sesión');
    expect(screen.getByLabelText('Contraseña')).toBeInTheDocument();
  });
  it('uses a restored authenticated session to return to the QR without requesting another login', async () => {
    localStorage.setItem('token', tokens.access_token);
    view({ pathname: '/login', state: { qrReturnTo: qr } });
    expect(await screen.findByText(qr)).toBeInTheDocument();
    expect(loginRequest).not.toHaveBeenCalled();
  });
  it('preserves the email and notice passed to login together with the QR destination', async () => {
    view({
      pathname: '/login',
      state: {
        qrReturnTo: qr,
        email: 'adult@qa.invalid',
        notice: 'Correo confirmado',
      },
    });
    expect(await screen.findByLabelText('Email')).toHaveValue('adult@qa.invalid');
    expect(screen.getByText('Correo confirmado')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Contraseña'), 'test-password');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText(qr)).toBeInTheDocument();
  });
});
