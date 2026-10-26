import { api } from '../api/axios';

export type StudentProfile = {
  phone: string | null;
  birthDate: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  medicalNotes: string | null;
  privateNotes: string | null;
  updatedAt: string | null;
  selfEmergencyName?: string | null;
  selfEmergencyPhone?: string | null;
  /** The student also trains in another school: only they change phone and birth date. */
  sharedLocked?: boolean;
};

export type StudentProfileInput = Partial<
  Omit<StudentProfile, 'updatedAt' | 'selfEmergencyName' | 'selfEmergencyPhone' | 'sharedLocked'>
>;

export type FollowUpContact = { at: string; by: string; note: string | null };

export type FollowUpItem = {
  userId: string;
  name: string;
  kind: 'beginner' | 'inactive';
  atRisk: boolean;
  phone: string | null;
  phoneIsEmergency: boolean;
  emergencyName: string | null;
  joinedAt: string;
  daysSinceJoined: number;
  lastPresentAt: string | null;
  daysSincePresent: number | null;
  effectiveDaysSincePresent?: number | null;
  presentLast14: number;
  recentlyContacted: boolean;
  lastContact: FollowUpContact | null;
};

export type TrialLead = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  forChild: boolean;
  age: number | null;
  slotLabel: string | null;
  message: string | null;
  status: 'NEW' | 'CONTACTED';
  createdAt: string;
};

export type FollowUpBoard = {
  dojoName: string;
  hasAttendance: boolean;
  nextClass: { name: string; weekday: number; startTime: string; date: string } | null;
  beginners: FollowUpItem[];
  inactive: FollowUpItem[];
  trials: TrialLead[];
};

export const getStudentProfile = async (dojoId: string, studentId: string) =>
  (await api.get<StudentProfile>(`/dojos/${dojoId}/students/${studentId}/profile`)).data;

export const saveStudentProfile = async (
  dojoId: string,
  studentId: string,
  data: StudentProfileInput,
) => (await api.put<StudentProfile>(`/dojos/${dojoId}/students/${studentId}/profile`, data)).data;

export const getFollowUps = async (dojoId: string) =>
  (await api.get<FollowUpBoard>(`/dojos/${dojoId}/follow-ups`)).data;

export const recordFollowUp = async (dojoId: string, userId: string, note?: string) =>
  (await api.post<FollowUpContact & { id: string }>(`/dojos/${dojoId}/follow-ups`, { userId, note })).data;
