import { api } from '../api/axios';

export type RenewalDecision = 'CONTINUE' | 'DECLINE';
export type RenewalSeason = {
  id: string;
  title: string;
  startsOn: string;
  endsOn: string;
  status: 'OPEN' | 'SCHEDULED' | 'CLOSED';
  invited: number;
};
export type RenewalSeasonDetail = RenewalSeason & {
  responses: Array<{ studentId: string; name: string; decision: RenewalDecision | null; respondedAt: string | null }>;
};
export type CurrentRenewal = {
  id: string;
  title: string;
  endsOn: string;
  decision: RenewalDecision | null;
  canRespond: boolean;
  needsConsents: boolean;
  missingDocuments: string[];
};

export const renewalDecisionLabel = {
  CONTINUE: 'Continuidad confirmada',
  DECLINE: 'No continuará',
};

const seasonsPath = (dojoId: string) => `/dojos/${dojoId}/renewal-seasons`;
const studentPath = (dojoId: string, studentId: string) => `/dojos/${dojoId}/students/${studentId}/renewal`;

export async function listRenewalSeasons(dojoId: string) {
  return (await api.get<RenewalSeason[]>(seasonsPath(dojoId))).data;
}

export async function getRenewalSeason(dojoId: string, id: string) {
  return (await api.get<RenewalSeasonDetail>(`${seasonsPath(dojoId)}/${id}`)).data;
}

export async function createRenewalSeason(dojoId: string, input: Pick<RenewalSeason, 'title' | 'startsOn' | 'endsOn'>) {
  return (await api.post<RenewalSeason>(seasonsPath(dojoId), input)).data;
}

export async function closeRenewalSeason(dojoId: string, id: string) {
  await api.patch(`${seasonsPath(dojoId)}/${id}/close`);
}

export async function getCurrentRenewal(dojoId: string, studentId: string) {
  return (await api.get<CurrentRenewal | null>(studentPath(dojoId, studentId))).data;
}

export async function respondToRenewal(dojoId: string, studentId: string, id: string, decision: RenewalDecision, reviewedDetails: boolean) {
  await api.patch(`${studentPath(dojoId, studentId)}/${id}`, { decision, reviewedDetails });
}
