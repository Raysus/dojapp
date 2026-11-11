import { api } from '../api/axios';
export type ClassIntention = {
  slotId: string;
  date: string;
  name: string;
  startTime: string;
  closesAt: string;
  open: boolean;
  absenceJustified?: boolean;
  confirmation: { attending: boolean; version: number; stale: boolean; byGuardian?: boolean } | null;
};
export type ClassIntentions = { canAct: boolean; sessions: ClassIntention[] };
export type ClassSessionReview = {
  closesAt: string;
  confirmations: { studentId: string; name: string; attending: boolean; stale: boolean }[];
  checkins: { studentId: string; name: string; createdAt: string }[];
};
export const listClassIntentions = async (dojo: string, student: string) =>
  (await api.get<ClassIntentions>(`/class-participation/dojos/${dojo}/students/${student}`)).data;
export const confirmClass = async (dojo: string, student: string, session: ClassIntention, attending: boolean) =>
  (
    await api.post(`/class-participation/dojos/${dojo}/confirmations`, {
      studentId: student,
      date: session.date,
      slotId: session.slotId,
      expectedVersion: session.confirmation?.version ?? null,
      attending,
    })
  ).data;
export const reviewClassSession = async (dojo: string, date: string, slotId: string) =>
  (await api.get<ClassSessionReview>(`/class-participation/dojos/${dojo}/session`, { params: { date, slotId } })).data;
export const createClassQr = async (dojo: string, date: string, slotId: string) =>
  (await api.post<{ svg: string; expiresAt: string }>(`/class-participation/dojos/${dojo}/qr`, { date, slotId })).data;
export const checkinClass = async (studentId: string, token: string) =>
  (await api.post<{ received: boolean; message: string }>('/class-participation/checkins', { studentId, token })).data;
