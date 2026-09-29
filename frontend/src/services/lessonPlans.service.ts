import { api } from '../api/axios'

export type BlockKind =
  | 'WARMUP'
  | 'KIHON'
  | 'KATA'
  | 'KUMITE'
  | 'GAMES'
  | 'CONDITIONING'
  | 'CLOSING'
  | 'OTHER'

export type LessonBlock = { kind: BlockKind; minutes: number; notes: string }

export type LessonPlan = {
  id: string
  title: string
  focus: string | null
  blocks: LessonBlock[]
  totalMinutes: number
  updatedAt: string
  timesUsed: number
  lastUsed: string | null
}

export type LessonPlanInput = { title: string; focus?: string; blocks: LessonBlock[] }

export type ClassPlan = {
  date: string
  slotId: string
  classMinutes: number | null
  plan: LessonPlan | null
  history: Array<{ date: string; planId: string; title: string }>
}

export async function listLessonPlans(dojoId: string) {
  return (await api.get<LessonPlan[]>(`/dojos/${dojoId}/lesson-plans`)).data
}

export async function createLessonPlan(dojoId: string, data: LessonPlanInput) {
  return (await api.post<LessonPlan>(`/dojos/${dojoId}/lesson-plans`, data)).data
}

export async function updateLessonPlan(dojoId: string, planId: string, data: Partial<LessonPlanInput>) {
  return (await api.patch<LessonPlan>(`/dojos/${dojoId}/lesson-plans/${planId}`, data)).data
}

export async function archiveLessonPlan(dojoId: string, planId: string) {
  await api.delete(`/dojos/${dojoId}/lesson-plans/${planId}`)
}

export async function getClassPlan(dojoId: string, date: string, slotId = '') {
  return (await api.get<ClassPlan>(`/dojos/${dojoId}/class-plan`, { params: { date, slotId } })).data
}

export async function setClassPlan(dojoId: string, data: { date: string; slotId?: string; planId: string | null }) {
  return (await api.put<ClassPlan>(`/dojos/${dojoId}/class-plan`, data)).data
}
