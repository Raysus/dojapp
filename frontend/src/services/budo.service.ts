import { api } from '../api/axios'

export type BudoKind = 'SEMINAR' | 'COURSE' | 'CAMP' | 'REFEREE' | 'OTHER'

export type BudoRecord = {
  id: string
  kind: BudoKind
  title: string
  date: string
  instructor: string | null
  place: string | null
  hours: number | null
  notes: string | null
  dojoName: string
}

export type TransferRecord = {
  id: string
  from: string
  to: string
  grade: string | null
  note: string | null
  by: string
  at: string
}

export type BudoBook = { records: BudoRecord[]; transfers: TransferRecord[] }

export type BudoGroup = {
  key: string
  kind: BudoKind
  title: string
  date: string
  instructor: string | null
  place: string | null
  hours: number | null
  people: Array<{ recordId: string; userId: string; name: string }>
}

export type TransferTargets = {
  organization: string | null
  dojos: Array<{ id: string; name: string; sameStyle: boolean }>
}

export async function listBudoGroups(dojoId: string) {
  return (await api.get<BudoGroup[]>(`/dojos/${dojoId}/budo-records`)).data
}

export async function addBudoRecord(
  dojoId: string,
  data: {
    userIds: string[]
    kind: BudoKind
    title: string
    date: string
    instructor?: string
    place?: string
    hours?: number
    notes?: string
  },
) {
  return (await api.post<{ added: number }>(`/dojos/${dojoId}/budo-records`, data)).data
}

export async function removeBudoRecord(dojoId: string, recordId: string) {
  await api.delete(`/dojos/${dojoId}/budo-records/${recordId}`)
}

export async function getStudentBudo(dojoId: string, studentId: string) {
  return (await api.get<BudoBook>(`/dojos/${dojoId}/students/${studentId}/budo`)).data
}

export async function getMyBudo() {
  return (await api.get<BudoBook>('/students/me/budo')).data
}

export async function getTransferTargets(dojoId: string) {
  return (await api.get<TransferTargets>(`/dojos/${dojoId}/transfer-targets`)).data
}

export async function transferStudent(dojoId: string, studentId: string, data: { toDojoId: string; note?: string }) {
  return (
    await api.post<{ ok: true; toDojoName: string; gradeCarried: boolean }>(
      `/dojos/${dojoId}/students/${studentId}/transfer`,
      data,
    )
  ).data
}
