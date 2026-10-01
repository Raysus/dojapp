import { api } from '../api/axios';

export const getMyDojos = async () => {
  const res = await api.get('/dojos/mine');
  return res.data;
};

export const getDojoGrades = async (dojoId: string) => {
  const res = await api.get(`/dojos/${dojoId}/grades`);
  return res.data as Array<{ id: string; name: string; order: number }>;
};

export const getDojoContents = async (dojoId: string) =>
  (await api.get(`/dojos/${dojoId}/contents`)).data;

export type CreateDojoContentInput = {
  title: string;
  type: 'PDF' | 'VIDEO' | 'TEXT' | 'LINK';
  url?: string;
  body?: string;
  gradeId?: string;
  scope?: 'DOJO' | 'ORGANIZATION';
  staffOnly?: boolean;
};

export const createDojoContent = async (dojoId: string, data: CreateDojoContentInput) => {
  const res = await api.post(`/dojos/${dojoId}/contents`, data);
  return res.data;
};

export type ContentPublishOptions = { organization: { id: string; name: string } | null };

export const getContentPublishOptions = async (dojoId: string) =>
  (await api.get<ContentPublishOptions>(`/dojos/${dojoId}/content-options`)).data;

export type DojoEvent = {
  id: string;
  dojoId: string;
  title: string;
  body: string;
  date: string;
  time: string | null;
  place: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CreateDojoEventInput = {
  title: string;
  body?: string;
  date: string;
  time?: string;
  place?: string;
};

export const getDojoEvents = async (dojoId: string) =>
  (await api.get<DojoEvent[]>(`/dojos/${dojoId}/events`)).data;

export const createDojoEvent = async (dojoId: string, data: CreateDojoEventInput) => {
  const res = await api.post(`/dojos/${dojoId}/events`, data);
  return res.data as DojoEvent;
};

export const updateDojoEvent = async (
  dojoId: string,
  eventId: string,
  data: Partial<CreateDojoEventInput>,
) => {
  const res = await api.patch(`/dojos/${dojoId}/events/${eventId}`, data);
  return res.data as DojoEvent;
};

export const deleteDojoEvent = async (dojoId: string, eventId: string) => {
  const res = await api.delete(`/dojos/${dojoId}/events/${eventId}`);
  return res.data as { ok: boolean };
};