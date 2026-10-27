import axios from "axios";
import { getApiBaseUrl } from "../platform/env";
import { api } from "../api/axios";
import type { ExamRubric } from "../platform/examRubric";
import type { ExamScores } from "../types/student";

export type DojoProgressMetric = {
  userId: string;
  name: string;
  grade: string | null;
  completed: number;
  total: number;
  percentage: number;
  lastActivity: string | null;
  attendancePercentage: number;
  lastPresentAt: string | null;
  daysSincePresent: number | null;
  effectiveDaysSincePresent?: number | null;
  inactive: boolean;
  examCalled: boolean;
  readyForExam: boolean;
  stripes?: number;
  maxStripes?: number;
  requirementsMet?: boolean | null;
  requirementGaps?: string[];
};

export type AttendanceMetrics = {
  dojoId: string;
  dojoName: string;
  totalClasses: number;
  avgAttendancePercentage: number;
  students: Array<{
    userId: string;
    userName: string;
    dojoId: string;
    dojoName: string;
    totalClasses: number;
    attendedClasses: number;
    attendancePercentage: number;
    lastPresentAt?: string | null;
    daysSincePresent?: number | null;
    effectiveDaysSincePresent?: number | null;
    inactive?: boolean;
  }>;
};

export type AttendanceForDate = Array<{
  userId: string;
  name: string;
  date: string;
  slotId?: string;
  present: boolean;
  late?: boolean;
  note?: string | null;
  regular?: boolean;
  justified?: boolean;
  makeup?: boolean;
  version?: number | null;
  participation?: "ACTIVE" | "PENDING_CONSENTS" | "SUSPENDED";
  medicalNotes?: string | null;
  emergencyName?: string | null;
  emergencyPhone?: string | null;
}>;

export type AttendanceByClass = {
  weeks: number;
  classes: Array<{
    slotId: string;
    name: string;
    weekday: number;
    startTime: string;
    endTime: string | null;
    archived: boolean;
    sessions: number;
    avgPresent: number;
    recent: Array<{ date: string; present: number }>;
  }>;
};

export type ExamBoardPending = {
  theory?: { required: boolean; passed: boolean; deadline: string | null };
  updatedAt: string;
  rubric: ExamRubric | null;
  id: string;
  studentId: string;
  name: string;
  email: string;
  currentGrade: { id: string; name: string; order: number } | null;
  targetGrade: { id: string; name: string; order: number } | null;
  calledAt: string;
  notes: string | null;
};

export type ExamResult = "PASSED" | "FAILED" | "DEFERRED";

export async function getDojoProgressMetrics(dojoId: string) {
  const res = await api.get(`/metrics/dojos/${dojoId}/metrics`);
  return res.data as DojoProgressMetric[];
}

export async function getAttendanceMetrics(dojoId: string) {
  const res = await api.get(`/dojos/${dojoId}/attendance/metrics`);
  return res.data as AttendanceMetrics;
}

export async function getAttendanceForDate(
  dojoId: string,
  dateISO?: string,
  slotId?: string,
) {
  const params: Record<string, string> = {};
  if (dateISO) params.date = dateISO;
  if (slotId) params.slotId = slotId;
  const res = await api.get(`/dojos/${dojoId}/attendance`, { params });
  return res.data as AttendanceForDate;
}

export async function markAttendance(
  dojoId: string,
  items: Array<{
    userId: string;
    present: boolean;
    late?: boolean;
    note?: string | null;
    date?: string;
    slotId?: string;
    expectedVersion?: number | null;
  }>,
  accessToken?: string,
) {
  const res = accessToken
    ? await axios.post(`${getApiBaseUrl()}/dojos/${dojoId}/attendance`, items, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
    : await api.post(`/dojos/${dojoId}/attendance`, items);
  return res.data as Array<{
    userId: string;
    present: boolean;
    late: boolean;
    version: number;
  }>;
}

export async function getAttendanceByClass(dojoId: string) {
  const res = await api.get(`/dojos/${dojoId}/attendance/by-class`);
  return res.data as AttendanceByClass;
}

export async function getExamBoard(dojoId: string) {
  const res = await api.get(`/dojos/${dojoId}/exam-board`);
  return res.data as { dojoId: string; pending: ExamBoardPending[] };
}

export type ExamEvaluation = {
  callId?: string;
  requestId?: string;
  expectedUpdatedAt?: string;
  notes?: string;
  scores?: ExamScores;
};

export async function resolveExamResult(
  dojoId: string,
  studentId: string,
  result: ExamResult,
  evaluation: ExamEvaluation = {},
  accessToken?: string,
) {
  const payload = {
    callId: evaluation.callId,
    requestId: evaluation.requestId,
    expectedUpdatedAt: evaluation.expectedUpdatedAt,
    result,
    notes: evaluation.notes?.trim() || undefined,
    scores:
      evaluation.scores && Object.keys(evaluation.scores).length
        ? evaluation.scores
        : undefined,
  };
  const path = `/dojos/${dojoId}/students/${studentId}/exam-call/result`;
  const res = accessToken
    ? await axios.post(`${getApiBaseUrl()}${path}`, payload, {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
    : await api.post(path, payload);
  return res.data;
}

export async function getExamRubrics(dojoId: string) {
  return (
    await api.get<{ rubrics: Record<string, ExamRubric> }>(
      `/dojos/${dojoId}/exam-rubrics`,
    )
  ).data.rubrics;
}
export async function saveExamRubric(
  dojoId: string,
  gradeId: string,
  rubric: ExamRubric,
) {
  return (await api.put(`/dojos/${dojoId}/exam-rubrics/${gradeId}`, rubric))
    .data;
}
