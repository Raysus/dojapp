import axios from 'axios';
import { getApiBaseUrl } from '../platform/env';

export type AuthTokens = {
  access_token: string;
  refresh_token: string;
  token_type?: string;
  expires_in?: string | number;
};

export type MfaChallenge = {
  mfa_required: true;
  mfa_token: string;
};

export const isMfaChallenge = (res: AuthTokens | MfaChallenge): res is MfaChallenge =>
  'mfa_required' in res && res.mfa_required === true;

export const loginRequest = async (
  email: string,
  password: string,
): Promise<AuthTokens | MfaChallenge> => {
  const res = await axios.post(`${getApiBaseUrl()}/auth/login`, {
    email,
    password,
  });

  return res.data;
};

export const loginMfaRequest = async (mfaToken: string, code: string): Promise<AuthTokens> => {
  const res = await axios.post(`${getApiBaseUrl()}/auth/login/mfa`, {
    mfa_token: mfaToken,
    code,
  });

  return res.data;
};

export type DemoVisitor = {
  name: string;
  email: string;
  dojoName?: string;
  privacyOk: boolean;
  contactOk: boolean;
};

export const demoSessionRequest = async (
  role: 'profesor' | 'alumno' | 'apoderado',
  visitor: DemoVisitor,
): Promise<AuthTokens> => {
  const res = await axios.post(`${getApiBaseUrl()}/demo/session`, { role, ...visitor });
  return res.data;
};

export const refreshRequest = async (refreshToken: string): Promise<AuthTokens> => {
  const res = await axios.post(`${getApiBaseUrl()}/auth/refresh`, {
    refresh_token: refreshToken,
  });

  return res.data;
};

export type PasswordTokenInfo = {
  purpose: 'INVITE' | 'RESET';
  name: string;
  email: string;
};

export const forgotPasswordRequest = async (email: string): Promise<void> => {
  await axios.post(`${getApiBaseUrl()}/auth/password/forgot`, { email });
};

export const checkPasswordToken = async (token: string): Promise<PasswordTokenInfo> => {
  const res = await axios.post(`${getApiBaseUrl()}/auth/password/check`, { token });
  return res.data;
};

export const verifyEmailRequest = async (token: string): Promise<{ ok: true; email: string }> => {
  const res = await axios.post(`${getApiBaseUrl()}/auth/email/verify`, { token });
  return res.data;
};

export const resetPasswordRequest = async (
  token: string,
  password: string,
): Promise<{ ok: true; email: string }> => {
  const res = await axios.post(`${getApiBaseUrl()}/auth/password/reset`, { token, password });
  return res.data;
};

export const logoutRequest = async (refreshToken?: string | null): Promise<void> => {
  try {
    await axios.post(`${getApiBaseUrl()}/auth/logout`, {
      refresh_token: refreshToken ?? undefined,
    });
  } catch {
    // Best-effort revoke
  }
};

export type SignupStyle = { id: string; name: string; art?: string };

export type SignupInput = {
  name: string;
  email: string;
  password: string;
  dojoName: string;
  styleId: string;
  acceptTerms: true;
  planSlug?: string;
};

export type SignupResult = AuthTokens & {
  dojoId: string;
  next: 'checkout' | 'setup';
  planSlug: string | null;
};

export const listSignupStyles = async (): Promise<SignupStyle[]> => {
  const res = await axios.get(`${getApiBaseUrl()}/signup/styles`);
  return res.data;
};

export const signupRequest = async (input: SignupInput): Promise<SignupResult> => {
  const res = await axios.post(`${getApiBaseUrl()}/signup`, input);
  return res.data;
};
