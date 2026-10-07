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
