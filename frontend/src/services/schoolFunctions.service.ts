import { api } from "../api/axios";
import type { TournamentMatch } from "./tournaments.service";
export type FunctionKind = "COORDINATOR" | "AUDITOR" | "TOURNAMENT_JUDGE";
export const functionLabels = {
  OWNER: "Responsable de escuela",
  TEACHING: "Instructor",
  COORDINATOR: "Coordinación",
  AUDITOR: "Auditoría y contabilidad",
  TOURNAMENT_JUDGE: "Juez de torneo",
};
export type Assignment = {
  id?: string;
  dojo: { id: string; name: string };
  kind: FunctionKind | "OWNER" | "TEACHING";
  tournament: { id: string; title: string } | null;
  tatami: string | null;
  endDate: string | null;
};
export type MyFunctions = {
  academicAssignments?: number;
  requiresAgreement: boolean;
  assignments: Assignment[];
};
export type FunctionGrant = {
  id: string;
  user: { id: string; name: string; email: string };
  kind: FunctionKind;
  tournament: { id: string; title: string } | null;
  tatami: string | null;
  startDate: string;
  endDate: string | null;
  revokedAt: string | null;
  version: string;
};
export type GrantDraft = {
  email: string;
  kind: FunctionKind;
  startDate: string;
  endDate?: string | null;
  tournamentId?: string | null;
  tatami?: string | null;
  expectedVersion?: string | null;
};
export type FunctionList = { owner: boolean; grants: FunctionGrant[] };
export type FunctionCalendar = {
  dojoName?: string;
  slots: {
    id: string;
    name: string | null;
    weekday: number;
    startTime: string;
    endTime: string | null;
  }[];
  changes: {
    id: string;
    date: string;
    slotId: string;
    status: string;
    note: string;
    startTime: string | null;
    endTime: string | null;
    replacementName: string | null;
    vacationId: string | null;
  }[];
  team: { id: string; name: string; role: string }[];
};
export type FunctionAudit = {
  dojoName?: string;
  from: string;
  until: string;
  truncated: boolean;
  movements: {
    id: string;
    title: string;
    kind: string;
    category: string;
    status: string;
    amountCents: number;
    occurredOn: string;
    paidOn: string | null;
  }[];
  activity: {
    id: string;
    actorName?: string | null;
    entity: string;
    action: string;
    summary: string;
    createdAt: string;
  }[];
};
export type JudgeBoard = {
  id: string;
  title: string;
  date: string;
  serverTime: string;
  entries: { id: string; name: string; screenNumber: number | null }[];
  categories: {
    id: string;
    name: string;
    discipline: string;
    matches: TournamentMatch[];
  }[];
};
export type JudgeResult = {
  requestId: string;
  expectedVersion: number;
  winnerEntryId: string;
  note: string;
};
export const workspacePath = (dojo: string) =>
  `/school-functions/dojos/${dojo}`;
export const getMyFunctions = async () =>
  (await api.get<MyFunctions>("/school-functions/mine")).data;
export const listFunctions = async (dojo: string) =>
  (await api.get<FunctionList>(`/dojos/${dojo}/functions`)).data;
export const saveFunction = async (dojo: string, body: GrantDraft) =>
  (await api.put(`/dojos/${dojo}/functions`, body)).data;
export const revokeFunction = async (
  dojo: string,
  id: string,
  expectedVersion: string,
) =>
  (await api.post(`/dojos/${dojo}/functions/${id}/revoke`, { expectedVersion }))
    .data;
export const getFunctionCalendar = async (dojo: string) =>
  (await api.get<FunctionCalendar>(`${workspacePath(dojo)}/calendar`)).data;
export const getFunctionAudit = async (
  dojo: string,
  from: string,
  until: string,
) =>
  (
    await api.get<FunctionAudit>(`${workspacePath(dojo)}/audit`, {
      params: { from, until },
    })
  ).data;
export const judgePath = (dojo: string, tournament: string) =>
  `${workspacePath(dojo)}/judge/${tournament}`;
export const getJudgeBoard = async (dojo: string, tournament: string, signal: AbortSignal) =>
  (await api.get<JudgeBoard>(judgePath(dojo, tournament), { signal, timeout: 10000 })).data;
export const sendJudgeResult = async (
  dojo: string,
  tournament: string,
  match: string,
  body: JudgeResult,
) =>
  (
    await api.post(
      `${judgePath(dojo, tournament)}/matches/${match}/result`,
      body,
    )
  ).data;
