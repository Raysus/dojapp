import { api } from '../api/axios';

export type ClassSlot = {
  id: string;
  dojoId: string;
  weekday: number;
  startTime: string;
  endTime: string | null;
  name: string;
  studentIds: string[];
  rosterConfigured: boolean;
  capacity?: number | null;
  waitlistStudentIds?: string[];
};

export type ClassSlotInput = {
  capacity?: number | null;
  weekday: number;
  startTime: string;
  endTime?: string | null;
  name: string;
};

export type MyScheduleBlock = {
  dojoId: string;
  dojoName: string;
  slots: ClassSlot[];
  next: { slotId: string; date: string; startTime?: string; name?: string; note?: string | null } | null;
};

export const getDojoSchedule = async (dojoId: string) =>
  (await api.get<ClassSlot[]>(`/dojos/${dojoId}/schedule`)).data;

export const createClassSlot = async (dojoId: string, data: ClassSlotInput) =>
  (await api.post<ClassSlot>(`/dojos/${dojoId}/schedule`, data)).data;

export const updateClassSlot = async (dojoId: string, slotId: string, data: Partial<ClassSlotInput> & { studentIds?: string[] }) =>
  (await api.patch<ClassSlot>(`/dojos/${dojoId}/schedule/${slotId}`, data)).data;

export const archiveClassSlot = async (dojoId: string, slotId: string) =>
  (await api.delete<{ ok: boolean }>(`/dojos/${dojoId}/schedule/${slotId}`)).data;

export const getMySchedule = async () =>
  (await api.get<MyScheduleBlock[]>('/students/me/schedule')).data;
