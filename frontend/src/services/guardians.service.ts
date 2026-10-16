import type { StudentContentsByDojo } from "./students.service";
import type { BudoBook } from "./budo.service";
import type { TournamentResults, TournamentCall } from "./tournaments.service";
import { api } from "../api/axios";
import type { ConsentDecision, MyConsentBlock } from "./consents.service";
import type { MyFee } from "./fees.service";
import type { MyScheduleBlock } from "./schedule.service";
import type {
  StudentStatsByDojo,
  StudentUpcomingEvent,
} from "./students.service";
import type { Medals } from "./tournaments.service";

export type Guardian = {
  id: string;
  name: string;
  email: string;
  relation: string | null;
  paymentResponsible: boolean;
  signedIn: boolean;
};

export type ChildDojo = {
  participation: "ACTIVE" | "PENDING_CONSENTS" | "SUSPENDED";
  contents: StudentContentsByDojo | null;
  tournaments: TournamentResults;
  budo: BudoBook;
  enrollmentUrl: string | null;
  dojoId: string;
  dojoName: string;
  stats: StudentStatsByDojo | null;
  schedule: MyScheduleBlock | null;
  events: StudentUpcomingEvent[];
  consents: MyConsentBlock | null;
  fee: MyFee | null;
};

export type Child = {
  studentId: string
  name: string
  relation: string | null
  medals: Medals
  dojos: ChildDojo[]
}

export async function listGuardians(dojoId: string, studentId: string) {
  return (await api.get<Guardian[]>(`/dojos/${dojoId}/students/${studentId}/guardians`)).data
}

export async function addGuardian(
  dojoId: string,
  studentId: string,
  data: { name: string; email: string; relation?: string; password?: string },
) {
  return (
    await api.post<{ guardians: Guardian[]; invitation: 'sent' | 'failed' | null }>(
      `/dojos/${dojoId}/students/${studentId}/guardians`,
      data,
    )
  ).data
}

export async function removeGuardian(dojoId: string, studentId: string, linkId: string) {
  return (await api.delete<Guardian[]>(`/dojos/${dojoId}/students/${studentId}/guardians/${linkId}`)).data
}

export async function sendGuardianLink(dojoId: string, studentId: string, linkId: string) {
  return (
    await api.post<{ ok: true; kind: 'invite' | 'reset'; email: string }>(
      `/dojos/${dojoId}/students/${studentId}/guardians/${linkId}/password-link`,
    )
  ).data
}

export async function getMyChildren() {
  return (await api.get<Child[]>('/guardians/me/children')).data
}

export async function signChildConsents(studentId: string, dojoId: string, decisions: ConsentDecision[]) {
  return (
    await api.post<MyConsentBlock | null>(`/guardians/me/children/${studentId}/consents`, { dojoId, decisions })
  ).data
}

export async function getChildCalls(studentId: string, dojoId: string) {
  return (
    await api.get<TournamentCall[]>(
      `/guardians/me/children/${studentId}/dojos/${dojoId}/tournament-calls`,
    )
  ).data;
}
