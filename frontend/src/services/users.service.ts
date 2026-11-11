import { api } from '../api/axios';
import { getCachedToken } from '../platform/token';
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
  canEditBirthDate?: boolean;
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
    canEditBirthDate?: boolean;
  };
};

let currentProfile: { token: string; expires: number; result: Promise<UserProfile> } | undefined;

export function getMyProfile(force = false): Promise<UserProfile> {
  const token = getCachedToken();
  if (!force && token && currentProfile?.token === token && currentProfile.expires > Date.now()) {
    return currentProfile.result;
  }
  const result = api.get<UserProfile>('/users/me').then(res => res.data);
  if (token) {
    const entry = { token, expires: Infinity, result };
    currentProfile = entry;
    void result.then(
      () => { entry.expires = Date.now() + 15000; },
      () => { if (currentProfile === entry) currentProfile = undefined; },
    );
  }
  return result;
}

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
  currentProfile = undefined;
  return res.data;
};

export const changeMyPassword = async (body: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean }> => {
  const res = await api.post<{ ok: boolean }>('/users/me/password', body);
  currentProfile = undefined;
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
  currentProfile = undefined;
  return res.data;
};

export const getMyAvatar = async () =>
  (await api.get<{ dataUrl: string | null; updatedAt: string | null }>('/users/me/avatar')).data;

export const saveMyAvatar = async (dataUrl: string) =>
  (await api.put<{ ok: true; updatedAt: string }>('/users/me/avatar', { dataUrl })).data;

export const removeMyAvatar = async () => {
  await api.delete('/users/me/avatar');
};

export type InstructorCredentialStatus = 'DECLARED' | 'PENDING' | 'VERIFIED' | 'REUPLOAD';

export type InstructorCredential = {
  grade: string;
  discipline: string | null;
  awardingBody: string | null;
  status: InstructorCredentialStatus;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
  version: string;
  document: {
    name: string;
    mime: string;
    size: number;
    uploadedAt: string;
  } | null;
};

export type MyInstructorCredentials = {
  credential: InstructorCredential | null;
  canManage: boolean;
};

export type AdminInstructorCredential = InstructorCredential & {
  user: { id: string; name: string; email: string };
};

const instructorCredentialsPath = '/users/me/instructor-credentials';

export const getMyInstructorCredentials = async (): Promise<MyInstructorCredentials> =>
  (await api.get<MyInstructorCredentials>(instructorCredentialsPath)).data;

export const updateMyInstructorCredentials = async (body: {
  grade: string;
  discipline: string;
  awardingBody: string;
  expectedVersion: string | null;
}): Promise<MyInstructorCredentials> =>
  (await api.patch<MyInstructorCredentials>(instructorCredentialsPath, body)).data;

export const uploadMyInstructorDocument = async (
  file: File,
  expectedVersion: string,
): Promise<MyInstructorCredentials> => {
  const body = new FormData();
  body.set('file', file);
  body.set('expectedVersion', expectedVersion);
  return (await api.put<MyInstructorCredentials>(`${instructorCredentialsPath}/document`, body)).data;
};

export const removeMyInstructorDocument = async (
  expectedVersion: string,
): Promise<MyInstructorCredentials> =>
  (await api.delete<MyInstructorCredentials>(`${instructorCredentialsPath}/document`, {
    data: { expectedVersion },
  })).data;

export const getMyInstructorDocument = async (): Promise<Blob> =>
  (await api.get<Blob>(`${instructorCredentialsPath}/document`, { responseType: 'blob' })).data;

export const listInstructorCredentials = async (params: {
  status?: InstructorCredentialStatus;
  page?: number;
}): Promise<{ items: AdminInstructorCredential[]; total: number; page: number; pageSize: number }> =>
  (await api.get('/admin/instructor-credentials', { params: { ...params, pageSize: 25 } })).data;

export const getInstructorDocumentForReview = async (userId: string): Promise<Blob> =>
  (await api.get<Blob>(`/admin/instructor-credentials/${encodeURIComponent(userId)}/document`, {
    responseType: 'blob',
  })).data;

export const reviewInstructorCredentials = async (userId: string, body: {
  expectedVersion: string;
  status: 'VERIFIED' | 'REUPLOAD';
  note: string;
}): Promise<{ user: AdminInstructorCredential['user']; credential: InstructorCredential }> =>
  (await api.post(`/admin/instructor-credentials/${encodeURIComponent(userId)}/review`, body)).data;
