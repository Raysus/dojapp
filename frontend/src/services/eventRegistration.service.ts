import { api } from '../api/axios';

export type EventRegistrationStatus = 'CONFIRMED' | 'WAITLISTED';

export type RegistrationEvent = {
  title: string; body: string; date: string; time: string | null;
  place: string | null; school: string; open: boolean; canCancel: boolean; available: number;
};

export type RegistrationTarget = {
  studentId: string; name: string; status: EventRegistrationStatus | null;
};

export type EventRegistrationStaffView = {
  title: string; capacity: number | null; open: boolean; accepting: boolean; canRecord: boolean;
  registrations: Array<{ id: string; status: EventRegistrationStatus; attendedAt: string | null; student: { name: string } }>;
};

export const eventRegistrationPath = (id: string) => `/eventos/${encodeURIComponent(id)}/inscripcion`;
const mine = (id: string) => `/event-registrations/${id}/mine`;
const staff = (dojoId: string, id: string) => `/dojos/${dojoId}/events/${id}/registrations`;

export async function getRegistrationEvent(id: string) {
  return (await api.get<RegistrationEvent>(`/public/events/${id}/registration`)).data;
}

export async function getRegistrationTargets(id: string) {
  return (await api.get<RegistrationTarget[]>(mine(id))).data;
}

export async function joinEvent(id: string, studentId: string) {
  return (await api.post<{ status: EventRegistrationStatus }>(mine(id), { studentId })).data;
}

export async function cancelEventRegistration(id: string, studentId: string) {
  await api.delete(`${mine(id)}/${studentId}`);
}

export async function getEventRegistrations(dojoId: string, id: string) {
  return (await api.get<EventRegistrationStaffView>(staff(dojoId, id))).data;
}

export async function configureEventRegistrations(dojoId: string, id: string, capacity: number, open: boolean) {
  await api.put(staff(dojoId, id), { capacity, open });
}

export async function recordEventAttendance(dojoId: string, id: string, registrationIds: string[]) {
  return (await api.post<{ recorded: number }>(`${staff(dojoId, id)}/attendance`, { registrationIds })).data;
}
