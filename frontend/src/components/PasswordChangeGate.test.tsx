import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import PasswordChangeGate from './PasswordChangeGate';
import { MIN_PASSWORD_LENGTH } from '../utils/password';
const temporaryPassword = 'temporary-test';
const chosenPassword = 'x'.repeat(MIN_PASSWORD_LENGTH);
const f = vi.hoisted(() => ({ user: { sub: 'qa-user', email: 'qa@example.invalid' } as {sub: string; email: string} | null, profile: vi.fn(), change: vi.fn() }));
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: f.user }) }));
vi.mock('../services/users.service', () => ({ getMyProfile: f.profile, changeMyPassword: f.change }));
beforeEach(() => { f.user = { sub: 'qa-user', email: 'qa@example.invalid' }; f.profile.mockResolvedValue({ mustChangePassword: true }); f.change.mockResolvedValue({}); });
const renderGate = () => render(<PasswordChangeGate><p>Application content</p></PasswordChangeGate>);
async function form(next = chosenPassword, confirm = next) {
  renderGate(); await screen.findByRole('dialog');
  fireEvent.change(screen.getByLabelText('Contraseña temporal'), { target: { value: temporaryPassword } });
  fireEvent.change(screen.getByLabelText(/Nueva contraseña/), { target: { value: next } });
  fireEvent.change(screen.getByLabelText('Repite la nueva contraseña'), { target: { value: confirm } });
  fireEvent.submit(screen.getByRole('button', { name: 'Guardar y continuar' }).closest('form')!);
}
it('does not request a profile for an anonymous session', () => { f.user = null; renderGate(); expect(f.profile).not.toHaveBeenCalled(); expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
it('does not prompt when a temporary password is not required', async () => { f.profile.mockResolvedValueOnce({ mustChangePassword: false }); renderGate(); await waitFor(() => expect(f.profile).toHaveBeenCalled()); expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
it('validates password length and matching confirmation before contacting the API', async () => {
  await form('short'); expect(await screen.findByRole('alert')).toHaveTextContent('al menos'); expect(f.change).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(/Nueva contraseña/), { target: { value: 'Long-password-123' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Guardar y continuar' }).closest('form')!); expect(screen.getByRole('alert')).toHaveTextContent('no coinciden'); expect(f.change).not.toHaveBeenCalled();
});
it('sends the chosen password and removes the prompt only after successful save', async () => {
  await form(); await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument()); expect(f.change).toHaveBeenCalledWith({ currentPassword: temporaryPassword, newPassword: chosenPassword });
});
it.each([['server', 'Temporal incorrecta'], ['generic', 'No se pudo cambiar la contraseña.']])('keeps the dialog and shows a %s failure', async (kind, text) => {
  f.change.mockRejectedValueOnce(kind === 'server' ? Object.assign(new Error(), { isAxiosError: true, response: { data: { message: text } } }) : Error('network'));
  await form(); expect(await screen.findByRole('alert')).toHaveTextContent(text); expect(screen.getByRole('dialog')).toBeInTheDocument(); expect(screen.getByRole('button', { name: 'Guardar y continuar' })).toBeEnabled();
});
it('ignores profile replies after unmount and handles failed profile reads', async () => {
  let finish!: (profile: {mustChangePassword: boolean}) => void; f.profile.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })); const view = renderGate(); view.unmount(); await act(async () => finish({ mustChangePassword: true }));
  f.profile.mockRejectedValueOnce(Error('offline')); renderGate(); await waitFor(() => expect(f.profile).toHaveBeenCalledTimes(2)); expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});
