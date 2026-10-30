import { api } from '../api/axios'

/** What a school already has set up; `onlinePayments` is null when online fee payments are off. */
export type DojoSetup = {
  schedule: boolean
  fees: boolean
  students: boolean
  page: boolean
  onlinePayments: boolean | null
}

export const getDojoSetup = async (dojoId: string): Promise<DojoSetup> => {
  const res = await api.get(`/dojos/${dojoId}/setup`)
  return res.data
}

export type NewSchoolInput = { dojoName: string; styleId: string; acceptTerms: true; planSlug?: string }

export type NewSchoolResult = { dojoId: string; next: 'checkout' | 'setup'; planSlug: string | null }

export const createMySchool = async (input: NewSchoolInput): Promise<NewSchoolResult> => {
  const res = await api.post('/signup/school', input)
  return res.data
}

export type StudentApproach = 'MANUAL' | 'IMPORT' | 'ENROLLMENT' | 'LATER'
export type SchoolSetup = {
  version: number
  step: number
  detailsReviewed: boolean
  studentApproach: StudentApproach | null
  completedAt: string | null
  ready: boolean
  school: { name: string; style: string; art: string | null; address: string | null; city: string | null; email: string | null; whatsapp: string | null }
  responsible: { name: string; email: string; verified: boolean }
  classes: Array<{ id: string; name: string; weekday: number; startTime: string; endTime: string | null; capacity: number | null }>
  plan: { name: string; amountCents: number } | null
  students: number
  pageEnabled: boolean
  enrollmentOpen: boolean
}
export const getSchoolSetup = async (dojoId: string) =>
  (await api.get<SchoolSetup>(`/dojos/${dojoId}/setup/wizard`)).data
export const saveSchoolSetup = async (dojoId: string, action: 'details' | 'class' | 'fees' | 'students' | 'step' | 'complete', input: object) =>
  (await api.put<SchoolSetup>(`/dojos/${dojoId}/setup/wizard/${action}`, input)).data
