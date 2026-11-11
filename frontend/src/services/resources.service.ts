import { api } from "../api/axios";
export type TrainingSpace = {
  id: string;
  name: string;
  capacity: number | null;
  archivedAt: string | null;
  version: string;
};
export type ResourcePlan = {
  id: string;
  title: string;
  slotId: string | null;
  eventId: string | null;
  startDate: string;
  endDate: string;
  startTime: string;
  durationMinutes: number;
  instructorId: string | null;
  spaceId: string | null;
  replacement: boolean;
  note: string;
  version: string;
  cancelledFrom: string | null;
  announcementId: string | null;
  instructor: { name: string } | null;
  space: { name: string } | null;
};
export type ResourceData = {
  today: string;
  canAnnounce: boolean;
  warning: string | null;
  spaces: TrainingSpace[];
  slots: {
    id: string;
    name: string;
    weekday: number;
    startTime: string;
    endTime: string | null;
  }[];
  team: { id: string; name: string }[];
  events: { id: string; title: string; date: string; time: string | null }[];
  plans: ResourcePlan[];
  sessions: {
    slotId: string | null;
    instructorId: string | null;
    date: string;
    startTime: string;
    endTime: string;
    spaceName: string | null;
    instructorName: string | null;
    title: string;
  }[];
};
export type PlanInput = {
  requestId: string;
  expectedVersion: string | null;
  slotId: string | null;
  eventId: string | null;
  title: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  instructorId: string | null;
  spaceId: string | null;
  replacement: boolean;
  note: string;
};
const base = (dojo: string) => `/dojos/${dojo}/resources`;
export const getResources = async (dojo: string) =>
  (await api.get<ResourceData>(base(dojo))).data;
export const saveSpace = async (
  dojo: string,
  body: {
    name: string;
    capacity: number | null;
    expectedVersion: string | null;
  },
  id?: string,
) =>
  (
    await api.request({
      method: id ? "patch" : "post",
      url: base(dojo) + "/spaces" + (id ? "/" + id : ""),
      data: body,
    })
  ).data;
export const archiveSpace = async (
  dojo: string,
  id: string,
  expectedVersion: string,
) =>
  (await api.post(base(dojo) + `/spaces/${id}/archive`, { expectedVersion }))
    .data;
export const saveResourcePlan = async (
  dojo: string,
  body: PlanInput,
  id?: string,
) =>
  (
    await api.request<{ id: string; version: string }>({
      method: id ? "patch" : "post",
      url: base(dojo) + "/plans" + (id ? "/" + id : ""),
      data: body,
    })
  ).data;
export const withdrawResourcePlan = async (
  dojo: string,
  id: string,
  expectedVersion: string,
) =>
  (await api.post(base(dojo) + `/plans/${id}/withdraw`, { expectedVersion }))
    .data;
export const announceResourcePlan = async (
  dojo: string,
  id: string,
  expectedVersion: string,
) =>
  (
    await api.post<{ id: string }>(base(dojo) + `/plans/${id}/announce`, {
      expectedVersion,
    })
  ).data;
