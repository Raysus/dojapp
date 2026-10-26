import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TwoFactorCard from './TwoFactorCard';
import { disableMfa, enableMfa, getMfaStatus, regenerateRecoveryCodes, startMfaSetup } from '../services/mfa.service';
const auth = vi.hoisted(() => ({ role: 'PROFESSOR', login: vi.fn() }));
vi.mock('../auth/AuthContext', () => ({
  useAuth: () => ({ user: { role: auth.role }, login: auth.login }),
}));
vi.mock('../services/mfa.service', () => ({
  disableMfa: vi.fn(),
  enableMfa: vi.fn(),
  getMfaStatus: vi.fn(),
  regenerateRecoveryCodes: vi.fn(),
  startMfaSetup: vi.fn(),
}));
const inactive = { enabled: false, enabledAt: null, recoveryCodesLeft: 0 };
const active = { enabled: true, enabledAt: '2026-10-26', recoveryCodesLeft: 2 };
const setup = {
  secret: 'TESTFIXTURE',
  otpauthUrl: 'otpauth://totp/QA',
  qrSvg: '<svg/>',
};
async function openSetup() {
  render(<TwoFactorCard />);
  await userEvent.click(
    await screen.findByRole('button', {
      name: 'Activar verificación en dos pasos',
    }),
  );
  await screen.findByAltText('Código QR para la app de autenticación');
}
async function code() {
  await userEvent.type(screen.getByLabelText('Código de la app (o de recuperación)'), '123456');
}
describe('two factor setup and recovery controls', () => {
  beforeEach(() => {
    auth.role = 'PROFESSOR';
    auth.login.mockReset();
    vi.mocked(getMfaStatus).mockReset().mockResolvedValue(inactive);
    vi.mocked(startMfaSetup).mockReset().mockResolvedValue(setup);
    vi.mocked(enableMfa)
      .mockReset()
      .mockResolvedValue({
        access_token: 'access-fixture',
        refresh_token: 'refresh-fixture',
        recoveryCodes: ['first-code', 'second-code'],
      });
    vi.mocked(disableMfa).mockReset().mockResolvedValue(undefined);
    vi.mocked(regenerateRecoveryCodes)
      .mockReset()
      .mockResolvedValue({ recoveryCodes: ['replacement-code'] });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it('loads status, recommends protection for school accounts and prepares a QR only on demand', async () => {
    await openSetup();
    expect(startMfaSetup).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Recomendada para cuentas/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir en la app' })).toHaveAttribute('href', setup.otpauthUrl);
    expect(screen.getByRole('button', { name: 'Activar' })).toBeDisabled();
  });
  it('enables MFA with an explicit code, replaces session tokens and shows recovery codes once', async () => {
    await openSetup();
    await code();
    await userEvent.click(screen.getByRole('button', { name: 'Activar' }));
    expect(enableMfa).toHaveBeenCalledWith('123456');
    expect(auth.login).toHaveBeenCalledWith({
      access_token: 'access-fixture',
      refresh_token: 'refresh-fixture',
    });
    expect(await screen.findByText(/Verificación en dos pasos activada/)).toBeInTheDocument();
    expect(screen.getByText(/first-code/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ya los guardé' }));
    expect(screen.queryByText(/first-code/)).not.toBeInTheDocument();
  });
  it('copies and downloads recovery codes on explicit actions', async () => {
    const user = userEvent.setup();
    const copy = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    const NativeURL = URL,
      create = vi.fn(() => 'blob:fixture'),
      revoke = vi.fn();
    vi.stubGlobal(
      'URL',
      class extends NativeURL {
        static createObjectURL = create;
        static revokeObjectURL = revoke;
      },
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    await openSetup();
    await code();
    await user.click(screen.getByRole('button', { name: 'Activar' }));
    await user.click(await screen.findByRole('button', { name: 'Copiar' }));
    expect(copy).toHaveBeenCalledWith('first-code\nsecond-code');
    await user.click(screen.getByRole('button', { name: 'Descargar' }));
    expect(create).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledWith('blob:fixture');
  });
  it('allows cancelling setup without enabling protection', async () => {
    await openSetup();
    await code();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByAltText('Código QR para la app de autenticación')).not.toBeInTheDocument();
    expect(enableMfa).not.toHaveBeenCalled();
  });
  it('requires password and code to disable MFA and returns to the inactive state', async () => {
    vi.mocked(getMfaStatus).mockResolvedValue(active);
    render(<TwoFactorCard />);
    await userEvent.click(await screen.findByRole('button', { name: 'Desactivar' }));
    await userEvent.type(screen.getByLabelText('Contraseña'), 'current-password');
    await code();
    await userEvent.click(screen.getByRole('button', { name: 'Desactivar' }));
    expect(disableMfa).toHaveBeenCalledWith('current-password', '123456');
    expect(await screen.findByText('Verificación en dos pasos desactivada.')).toBeInTheDocument();
  });
  it('regenerates codes after verification and discards the previous set', async () => {
    vi.mocked(getMfaStatus).mockResolvedValue(active);
    render(<TwoFactorCard />);
    await userEvent.click(
      await screen.findByRole('button', {
        name: 'Nuevos códigos de recuperación',
      }),
    );
    await code();
    await userEvent.click(screen.getByRole('button', { name: 'Generar códigos' }));
    expect(regenerateRecoveryCodes).toHaveBeenCalledWith('123456');
    expect(await screen.findByText('replacement-code')).toBeInTheDocument();
    expect(screen.getByText(/Te quedan 1 códigos/)).toBeInTheDocument();
  });
  it('can cancel disabling or regeneration without sending a mutation', async () => {
    vi.mocked(getMfaStatus).mockResolvedValue(active);
    render(<TwoFactorCard />);
    await userEvent.click(await screen.findByRole('button', { name: 'Desactivar' }));
    await code();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(disableMfa).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Nuevos códigos de recuperación' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(regenerateRecoveryCodes).not.toHaveBeenCalled();
  });
  it.each(['status', 'setup', 'enable', 'disable', 'regenerate'])(
    'shows %s failures without changing security status',
    async (operation) => {
      const error = new Error('service failure');
      if (operation === 'status') {
        vi.mocked(getMfaStatus).mockRejectedValue(error);
        render(<TwoFactorCard />);
        expect(await screen.findByText('No se pudo cargar la verificación en dos pasos.')).toBeInTheDocument();
        return;
      }
      if (operation === 'setup') {
        vi.mocked(startMfaSetup).mockRejectedValue(error);
        render(<TwoFactorCard />);
        await userEvent.click(
          await screen.findByRole('button', {
            name: 'Activar verificación en dos pasos',
          }),
        );
        expect(await screen.findByText('No se pudo iniciar la configuración.')).toBeInTheDocument();
        return;
      }
      if (operation === 'enable') {
        vi.mocked(enableMfa).mockRejectedValue(error);
        await openSetup();
        await code();
        await userEvent.click(screen.getByRole('button', { name: 'Activar' }));
        expect(await screen.findByText('No se pudo activar.')).toBeInTheDocument();
        expect(auth.login).not.toHaveBeenCalled();
        return;
      }
      vi.mocked(getMfaStatus).mockResolvedValue(active);
      render(<TwoFactorCard />);
      if (operation === 'disable') {
        vi.mocked(disableMfa).mockRejectedValue(error);
        await userEvent.click(await screen.findByRole('button', { name: 'Desactivar' }));
        await userEvent.type(screen.getByLabelText('Contraseña'), 'password');
        await code();
        await userEvent.click(screen.getByRole('button', { name: 'Desactivar' }));
        expect(await screen.findByText('No se pudo desactivar.')).toBeInTheDocument();
      } else {
        vi.mocked(regenerateRecoveryCodes).mockRejectedValue(error);
        await userEvent.click(
          await screen.findByRole('button', {
            name: 'Nuevos códigos de recuperación',
          }),
        );
        await code();
        await userEvent.click(screen.getByRole('button', { name: 'Generar códigos' }));
        expect(await screen.findByText('No se pudieron generar códigos nuevos.')).toBeInTheDocument();
      }
      expect(screen.getByText('Activa.')).toBeInTheDocument();
    },
  );
  it('uses provider and network errors where available for student accounts', async () => {
    auth.role = 'STUDENT';
    vi.mocked(startMfaSetup).mockRejectedValue({
      isAxiosError: true,
      response: { data: { message: 'Espera antes de intentarlo' } },
    });
    render(<TwoFactorCard />);
    await userEvent.click(
      await screen.findByRole('button', {
        name: 'Activar verificación en dos pasos',
      }),
    );
    expect(await screen.findByText('Espera antes de intentarlo')).toBeInTheDocument();
    expect(screen.getByText(/Además de la contraseña/)).not.toHaveTextContent('Recomendada');
  });
});
