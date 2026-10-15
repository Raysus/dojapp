import axios from 'axios';
import { api } from '../api/axios';
import { getApiBaseUrl } from '../platform/env';

export type ClassSummary = { total: number; present: number; absent: number; late: number; justifiedAbsent: number; makeupExpected: number; makeupPresent: number };
export type ClosureInput = { date: string; slotId: string; worked: string; nextClass: string; notes: string; requestId: string; expectedVersion: number | null };
export type ClassClosure = Omit<ClosureInput, 'requestId' | 'expectedVersion'> & { id: string; version: number; closedAt: string; closedBy: { name: string } | null; summary: ClassSummary; planTitle: string | null };
export type ClosureView = { current: ClassClosure | null; previous: ClassClosure | null };
export const getClassClosure = async (dojoId: string, date: string, slotId = '') =>
  (await api.get<ClosureView>(`/dojos/${dojoId}/class-closure`, { params: { date, slotId } })).data;
export const saveClassClosure = async (dojoId: string, input: ClosureInput, token: string) =>
  (await axios.put<ClassClosure>(`${getApiBaseUrl()}/dojos/${dojoId}/class-closure`, input, { headers: { Authorization: `Bearer ${token}` } })).data;
