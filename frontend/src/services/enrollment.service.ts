import { api } from "../api/axios";
import type { ConsentDecision } from "./consents.service";
import type { ConsentDefinition } from "../legal/consents";
export type AccessMode = "MANAGED" | "SHARED" | "INDEPENDENT";
export type EnrollmentInput = {
  studentName: string;
  studentRut: string;
  birthDate: string;
  studentEmail?: string;
  accessMode: AccessMode;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  relation?: string;
  forChild: boolean;
  adultResponsible: true;
  emergencyName: string;
  emergencyPhone: string;
  medicalNotes?: string;
  decisions: ConsentDecision[];
  consentVersion: string;
  acceptTerms: true;
  website?: string;
};
export type EnrollmentRow = Omit<
  EnrollmentInput,
  "adultResponsible" | "acceptTerms"
> & {
  id: string;
  reviewStage?: string;
  trialDate?: string | null;
  trialSlotId?: string | null;
  trialReservedAt?: string | null;
  trialAttendance?: 'ATTENDED' | 'MISSED' | null;
  trialAttendanceOn?: string | null;
  stageNote?: string | null;
  status: "PENDING_EMAIL" | "PENDING_REVIEW" | "APPROVED" | "REJECTED";
  verifiedAt: string | null;
  createdAt: string;
  studentId: string | null;
  reviewNote: string | null;
};
export const enrollmentForm = async (slug: string) =>
  (
    await api.get<{
      name: string;
      slug: string;
      requirements?: Array<{id:string;title:string;required:boolean;expiryRequired:boolean}>;
      consents: ConsentDefinition[];
      consentVersion: string;
    }>(`/public/enrollments/schools/${encodeURIComponent(slug)}`)
  ).data;
export const submitEnrollment = async (slug: string, data: EnrollmentInput) =>
  (
    await api.post(
      `/public/enrollments/schools/${encodeURIComponent(slug)}`,
      data,
    )
  ).data;
export const inspectEnrollment = async (token: string) =>
  (
    await api.post<{
      studentName: string;
      contactName: string;
      schoolName: string;
      alreadyVerified: boolean;
      trial?: { date: string; name: string; startTime: string | null; endTime: string | null; available: boolean } | null;
      decisions: Array<
        ConsentDecision & { textSnapshot: string; version: string }
      >;
    }>("/public/enrollments/inspect", { token })
  ).data;
export const verifyEnrollment = async (token: string) =>
  (await api.post("/public/enrollments/verify", { token })).data;
export const getEnrollmentSettings = async (dojoId: string) =>
  (
    await api.get<{ open: boolean; url: string | null }>(
      `/dojos/${dojoId}/enrollments/settings`,
    )
  ).data;
export const setEnrollmentOpen = async (dojoId: string, open: boolean) =>
  (
    await api.put<{ open: boolean; url: string | null }>(
      `/dojos/${dojoId}/enrollments/settings`,
      { open },
    )
  ).data;
export const listEnrollments = async (dojoId: string, id?: string) =>
  (await api.get<EnrollmentRow[]>(`/dojos/${dojoId}/enrollments`, { params: { id } })).data;
export const reviewEnrollment = async (
  dojoId: string,
  id: string,
  data: { status: "APPROVED" | "REJECTED"; gradeId?: string; note?: string },
) =>
  (
    await api.patch<{
      studentId: string | null;
      invitation: "sent" | "failed" | null;
    }>(`/dojos/${dojoId}/enrollments/${id}`, data)
  ).data;
export type StudentAccess = {
  canEdit: boolean;
  accessMode: AccessMode;
  email: string;
  birthDate: string;
  participation: string;
  guardians: Array<{
    guardianId: string;
    paymentResponsible: boolean;
    guardian: { name: string };
  }>;
};
export const getStudentAccess = async (dojoId: string, studentId: string) =>
  (
    await api.get<StudentAccess>(
      `/dojos/${dojoId}/students/${studentId}/access`,
    )
  ).data;
export const saveStudentAccess = async (
  dojoId: string,
  studentId: string,
  data: {
    accessMode: AccessMode;
    birthDate: string;
    email?: string;
    paymentGuardianId?: string;
  },
) =>
  (
    await api.put<StudentAccess>(
      `/dojos/${dojoId}/students/${studentId}/access`,
      data,
    )
  ).data;
