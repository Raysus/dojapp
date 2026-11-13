import { api } from '../api/axios';

export type PassBatchInput = { action: 'ISSUE'; ids: string[]; sessions: number; startsOn: string; endsOn: string }
  | { action: 'REVOKE'; ids: string[] };
export type PassBatchPreview = { preview: string; ready: boolean; rows: Array<{ id: string; name: string; problem: string | null }> };

const schoolPath = (id: string) => `/dojos/${id}`;

export async function previewPassBatch(dojoId: string, data: PassBatchInput) {
  return (await api.post<PassBatchPreview>(`${schoolPath(dojoId)}/class-pass-batches/preview`, data)).data;
}

export async function applyPassBatch(dojoId: string, data: PassBatchInput & { preview: string; requestId: string }) {
  return (await api.post<{ count: number }>(`${schoolPath(dojoId)}/class-pass-batches`, data)).data;
}

export type ReportCadence = 'WEEKLY' | 'MONTHLY';
export type ReportBoard = {
  schedules: Array<{ cadence: ReportCadence; nextDueOn: string }>;
  reports: Array<{ cadence: ReportCadence; from: string; until: string; present: number; absent: number;
    closedClasses: number; applications: number; enrollments: number; generatedAt: string }>;
};

export async function listScheduledReports(dojoId: string) {
  return (await api.get<ReportBoard>(`${schoolPath(dojoId)}/scheduled-reports`)).data;
}

export async function toggleReportSchedule(dojoId: string, cadence: ReportCadence, enabled: boolean) {
  await api.put(`${schoolPath(dojoId)}/scheduled-reports/${cadence}`, { enabled });
}

export type IncidentCategory = 'SAFETY' | 'CONDUCT' | 'FACILITIES' | 'OTHER';
export type ClassIncident = {
  id: string; occurredOn: string; className: string | null; category: IncidentCategory; facts: string;
  actionTaken: string; followUp: string; nextReviewOn: string | null; closedAt: string | null; version: number;
};

export async function listClassIncidents(dojoId: string, closed: boolean, page: number) {
  return (await api.get<{ rows: ClassIncident[]; more: boolean }>(`${schoolPath(dojoId)}/class-incidents`, {
    params: { closed: closed ? '1' : '0', page },
  })).data;
}

export async function createClassIncident(dojoId: string, data: Pick<ClassIncident, 'occurredOn' | 'category' | 'facts' | 'actionTaken'> & { requestId: string; slotId?: string }) {
  return (await api.post<{ id: string }>(`${schoolPath(dojoId)}/class-incidents`, data)).data;
}

export async function reviewClassIncident(dojoId: string, id: string, data: { version: number; followUp: string; close: boolean; nextReviewOn?: string }) {
  await api.patch(`${schoolPath(dojoId)}/class-incidents/${id}`, data);
}
