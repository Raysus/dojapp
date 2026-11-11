import { api } from '../api/axios';

export type TrialAttendance = 'ATTENDED' | 'MISSED' | 'PENDING';
export type EnrollmentConversion = {
  received: number;
  verified: number;
  booked: number;
  attended: number;
  enrolled: number;
  more: boolean;
  followUp: Array<{
    id: string;
    studentName: string;
    createdAt: string;
    status: 'PENDING_EMAIL' | 'PENDING_REVIEW';
    reviewStage: string;
    trialDate: string | null;
    trialAttendance: Exclude<TrialAttendance, 'PENDING'> | null;
    trialAttendanceOn: string | null;
  }>;
};

export type SchoolDay = {
  classes: Array<{ id: string; name: string; startTime: string; cancelled: boolean; upcoming: boolean; saved: number; missing: number; closed: boolean }>;
  generalRecords: number;
  generalClosed: boolean;
  next: { id: string; name: string; date: string; startTime: string; planTitle: string | null } | null;
};

export type PassInput = { studentId: string; sessions: number; startsOn: string; endsOn: string };
export type ClassPass = PassInput & {
  id: string;
  student: { name: string };
  used: number;
  remaining: number;
  revokedAt: string | null;
};

export async function getConversion(dojoId: string, from: string, until: string) {
  return (await api.get<EnrollmentConversion>(`/dojos/${dojoId}/enrollment-conversion`, { params: { from, until } })).data;
}

export async function markTrialAttendance(dojoId: string, id: string, day: string, status: TrialAttendance) {
  await api.patch(`/dojos/${dojoId}/enrollment-conversion/${id}/trial`, { day, status });
}

export async function getSchoolDay(dojoId: string, date: string) {
  return (await api.get<SchoolDay>(`/dojos/${dojoId}/school-day`, { params: { date } })).data;
}

export async function listClassPasses(dojoId: string, studentId?: string, staff?: boolean) {
  return (await api.get<ClassPass[]>(`/dojos/${dojoId}/class-passes`, { params: { studentId, staff: staff ? '1' : undefined } })).data;
}

export async function issueClassPass(dojoId: string, data: PassInput & { requestId: string }) {
  await api.post(`/dojos/${dojoId}/class-passes`, data);
}

export async function revokeClassPass(dojoId: string, id: string) {
  await api.patch(`/dojos/${dojoId}/class-passes/${id}/revoke`);
}
