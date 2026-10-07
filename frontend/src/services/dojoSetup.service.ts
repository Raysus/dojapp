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
