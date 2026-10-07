import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import EmailVerifyNotice from './EmailVerifyNotice';
import { renderWithProviders } from '../test/test-utils';
import type { UserProfile } from '../services/users.service';

vi.mock('../services/users.service', async importOriginal => ({
  ...(await importOriginal<typeof import('../services/users.service')>()),
  getMyProfile: vi.fn(),
  resendEmailVerification: vi.fn(),
}));

import { getMyProfile, resendEmailVerification } from '../services/users.service';

const profile = (emailVerified: boolean) =>
  ({ id: 'u1', email: 'sensei@dojo.cl', name: 'Sensei', role: 'PROFESSOR', dojos: [], emailVerified }) as unknown as UserProfile;

describe('EmailVerifyNotice', () => {
  beforeEach(() => {
    vi.mocked(getMyProfile).mockReset();
    vi.mocked(resendEmailVerification).mockReset();
  });

  it('asks an unconfirmed sensei to confirm and resends the link', async () => {
    vi.mocked(getMyProfile).mockResolvedValue(profile(false));
    vi.mocked(resendEmailVerification).mockResolvedValue({ ok: true, alreadyVerified: false });
    renderWithProviders(<EmailVerifyNotice />);

    expect(await screen.findByText('sensei@dojo.cl')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reenviar enlace' }));
    expect(await screen.findByText(/revisa tu correo/i)).toBeInTheDocument();
  });

  it('stays hidden once the email is confirmed', async () => {
    vi.mocked(getMyProfile).mockResolvedValue(profile(true));
    renderWithProviders(<EmailVerifyNotice />);
    await vi.waitFor(() => expect(getMyProfile).toHaveBeenCalled());
    expect(screen.queryByText(/confirma tu correo/i)).not.toBeInTheDocument();
  });
});
