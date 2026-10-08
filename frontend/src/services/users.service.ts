import { api } from '../api/axios';
import type { AuthTokens } from './auth.service';

export type ProfileDojo = {
  id: string;
  name: string;
  role: 'STUDENT' | 'INSTRUCTOR' | 'PROFESSOR';
  grade: { id: string; name: string; order: number } | null;
};

export type PersonalData = {
  phone: string | null;
  birthDate: string | null;
  commune: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
};

export type UserProfile = {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'PROFESSOR' | 'STUDENT' | 'GUARDIAN';
  createdAt: string;
  processorAgreementAcceptedAt?: string | null;
  processorAgreementVersion?: string | null;
  mustChangePassword?: boolean;
  emailVerified?: boolean;
  dojos: ProfileDojo[];
  children?: number;
  rut?: string | null;
  profile?: PersonalData;
  avatarUpdatedAt?: string | null;
};

export type UpdateProfileResult = AuthTokens & {
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
    createdAt: string;
    profile?: PersonalData;
  };
};

export const getMyProfile = async (): Promise<UserProfile> => {
  const res = await api.get<UserProfile>('/users/me');
  return res.data;
};

export const resendEmailVerification = async (): Promise<{
  ok: true;
  alreadyVerified: boolean;
  email?: string;
}> => {
  const res = await api.post('/auth/email/resend');
  return res.data;
};

export const updateMyProfile = async (
  body: { name?: string; email?: string; currentPassword?: string } & Partial<Record<keyof PersonalData, string>>,
): Promise<UpdateProfileResult> => {
  const res = await api.patch<UpdateProfileResult>('/users/me', body);
  return res.data;
};

export const changeMyPassword = async (body: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean }> => {
  const res = await api.post<{ ok: boolean }>('/users/me/password', body);
  return res.data;
};

export const logoutOtherSessions = async (): Promise<AuthTokens & { ok: boolean }> => {
  const res = await api.post<AuthTokens & { ok: boolean }>('/users/me/logout-others');
  return res.data;
};

/** Portabilidad / acceso (Ley 21.719): copia estructurada de los datos del titular. */
export const exportMyData = async (): Promise<Record<string, unknown>> => {
  const res = await api.get<Record<string, unknown>>('/users/me/export');
  return res.data;
};

export const acceptProcessorAgreement = async (): Promise<{
  ok: boolean;
  processorAgreementAcceptedAt: string;
  processorAgreementVersion: string;
}> => {
  const res = await api.post<{
    ok: boolean;
    processorAgreementAcceptedAt: string;
    processorAgreementVersion: string;
  }>('/users/me/processor-agreement');
  return res.data;
};

export const getMyAvatar = async () =>
  (await api.get<{ dataUrl: string | null; updatedAt: string | null }>('/users/me/avatar')).data;

export const saveMyAvatar = async (dataUrl: string) =>
  (await api.put<{ ok: true; updatedAt: string }>('/users/me/avatar', { dataUrl })).data;

export const removeMyAvatar = async () => {
  await api.delete('/users/me/avatar');
};
