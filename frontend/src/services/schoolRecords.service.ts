import { api } from '../api/axios';
export type StudentState = 'ACTIVE' | 'PAUSED' | 'WITHDRAWN';
export type ContinuityEvent = {
  id: string;
  kind: 'PAUSE' | 'WITHDRAWAL' | 'RETURN';
  startDate: string;
  endDate: string | null;
  reason: string | null;
  cancelledFrom: string | null;
  createdAt: string;
};
export type StudentContinuity = {
  studentId: string;
  version: string | null;
  today: string;
  state: StudentState;
  events: ContinuityEvent[];
  canManage?: boolean;
  financialPolicy?: string;
};
export type StudentReport = {
  studentId: string;
  name: string;
  state: StudentState;
  recorded: number;
  present: number;
  absent: number;
  late: number;
  justified: number;
  excluded: number;
  percentage: number | null;
};
export type SchoolReport = {
  dojo: { id: string; name: string };
  slots: { id: string; name: string | null }[];
  from: string;
  until: string;
  canManage: boolean;
  students: StudentReport[];
  attendance: {
    studentId: string;
    name: string;
    date: string;
    slotId: string;
    className: string;
    present: boolean;
    late: boolean;
    justified: boolean;
    excluded: boolean;
    excludedReason: string | null;
  }[];
  events: (ContinuityEvent & { studentId: string; name: string })[];
  summary: {
    students: number;
    recorded: number;
    present: number;
    absent: number;
    justified: number;
    withoutRecords: number;
    withdrawals: number;
    returns: number;
    paused: number;
    cohortAtStart: number;
    cohortWithdrawals: number;
    withdrawalRate: number | null;
  };
  criteria: string;
};
export const recordsPath = (dojoId: string) => `/dojos/${dojoId}/records`;
export const readSchoolReport = async (
  dojoId: string,
  params: { from: string; until: string; slotId?: string; studentId?: string },
) =>
  (await api.get<SchoolReport>(`${recordsPath(dojoId)}/report`, { params }))
    .data;
export const readStudentContinuity = async (
  dojoId: string,
  studentId: string,
) =>
  (
    await api.get<StudentContinuity>(
      `${recordsPath(dojoId)}/students/${studentId}/continuity`,
    )
  ).data;
export const appendContinuity = async (
  dojoId: string,
  studentId: string,
  body: {
    kind: ContinuityEvent['kind'];
    startDate: string;
    endDate?: string;
    reason: string;
    expectedVersion: string | null;
    requestId: string;
  },
) =>
  (
    await api.post<StudentContinuity>(
      `${recordsPath(dojoId)}/students/${studentId}/continuity`,
      body,
    )
  ).data;
export const withdrawStudentPause = async (
  dojoId: string,
  studentId: string,
  eventId: string,
  expectedVersion: string,
) =>
  (
    await api.post<StudentContinuity>(
      `${recordsPath(dojoId)}/students/${studentId}/continuity/events/${eventId}/withdraw`,
      { expectedVersion },
    )
  ).data;
