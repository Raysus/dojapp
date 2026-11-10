import axios from 'axios';

export function requiresProcessorAgreement(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.data?.code === 'PROCESSOR_AGREEMENT_REQUIRED';
}

export function apiErrorMessage(error: unknown): string | undefined {
  if (!axios.isAxiosError(error)) return undefined;
  const message = (error.response?.data as { message?: string | string[] } | undefined)?.message;
  if (Array.isArray(message)) return message.join(' ');
  return message || undefined;
}
