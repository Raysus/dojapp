import { api } from '../api/axios';
import type { AuthTokens } from './auth.service';

export type MfaStatus = {
  enabled: boolean;
  enabledAt: string | null;
  recoveryCodesLeft: number;
};

export type MfaSetup = {
  secret: string;
  otpauthUrl: string;
  qrSvg: string;
};

export const getMfaStatus = async (): Promise<MfaStatus> => {
  const res = await api.get<MfaStatus>('/auth/mfa');
  return res.data;
};

export const startMfaSetup = async (): Promise<MfaSetup> => {
  const res = await api.post<MfaSetup>('/auth/mfa/setup');
  return res.data;
};

export const enableMfa = async (code: string): Promise<AuthTokens & { recoveryCodes: string[] }> => {
  const res = await api.post<AuthTokens & { recoveryCodes: string[] }>('/auth/mfa/enable', { code });
  return res.data;
};

export const disableMfa = async (password: string, code: string): Promise<void> => {
  await api.post('/auth/mfa/disable', { password, code });
};

export const regenerateRecoveryCodes = async (code: string): Promise<{ recoveryCodes: string[] }> => {
  const res = await api.post<{ recoveryCodes: string[] }>('/auth/mfa/recovery-codes', { code });
  return res.data;
};
