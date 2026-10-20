import axios from 'axios';
import { getApiBaseUrl } from '../platform/env';
import { api } from '../api/axios';

export type ClassRequest = {
  slotName?: string | null; makeupClassName?: string | null;
  id: string; studentId: string; date: string; slotId: string; reason: string;
  status: 'PENDING' | 'JUSTIFIED' | 'REJECTED' | 'CANCELLED'; reviewNote: string | null;
  makeupDate: string | null; makeupSlotId: string | null;
  makeupStatus: 'NONE' | 'REQUESTED' | 'CONFIRMED' | 'WAITLISTED' | 'CANCELLED';
  student: { name: string }; createdBy: { name: string } | null; reviewedBy: { name: string } | null;
};
export type ClassRequestInput = {
  clientRequestId?: string; studentId?: string; date: string; slotId?: string; reason: string; makeupDate?: string; makeupSlotId?: string;
};
const path = (dojoId: string) => `/dojos/${dojoId}/class-requests`;
export const listClassRequests = async (dojoId: string, studentId?: string, staff = false) =>
  (await api.get<ClassRequest[]>(`${path(dojoId)}${staff ? '' : '/mine'}`, { params: { studentId } })).data;
export const createClassRequest = async (dojoId: string, data: ClassRequestInput, accessToken?: string) =>
  (await (accessToken
    ? axios.post<ClassRequest>(`${getApiBaseUrl()}${path(dojoId)}/mine`, data, { headers: { Authorization: `Bearer ${accessToken}` } })
    : api.post<ClassRequest>(`${path(dojoId)}/mine`, data))).data;
export const cancelClassRequest = async (dojoId: string, id: string) =>
  (await api.post<ClassRequest>(`${path(dojoId)}/${id}/cancel`)).data;
export const reviewClassRequest = async (dojoId: string, id: string, data: { status: 'JUSTIFIED' | 'REJECTED'; note?: string }) =>
  (await api.patch<ClassRequest>(`${path(dojoId)}/${id}/review`, data)).data;
