import axios from 'axios'
import { api } from '../api/axios'
import { getApiBaseUrl } from '../platform/env'

export type PublicSlot = {
  id: string
  weekday: number
  startTime: string
  endTime: string | null
  name: string
  label: string
}

export type PublicSchool = {
  enrollmentOpen?: boolean;
  slug: string;
  name: string;
  style: string;
  organization: string | null;
  about: string | null;
  address: string | null;
  city: string | null;
  whatsapp: string | null;
  email: string | null;
  instagram: string | null;
  trialOpen: boolean;
  demo: boolean;
  slots: PublicSlot[];
};

export type TrialRequestInput = {
  name: string
  email?: string | null
  phone?: string | null
  forChild: boolean
  age?: number | null
  slotId?: string | null
  message?: string | null
  consent: boolean
  website?: string
}

export type SchoolPageSettings = {
  name: string
  slug: string | null
  url: string | null
  enabled: boolean
  trialOpen: boolean
  about: string | null
  address: string | null
  city: string | null
  whatsapp: string | null
  email: string | null
  instagram: string | null
  newTrials: number
}

export type SchoolPageInput = Omit<SchoolPageSettings, 'name' | 'slug' | 'url' | 'newTrials'>

export type TrialStatus = 'NEW' | 'CONTACTED' | 'CLOSED'

export type TrialRequest = {
  id: string
  name: string
  email: string | null
  phone: string | null
  forChild: boolean
  age: number | null
  slotLabel: string | null
  message: string | null
  status: TrialStatus
  createdAt: string
}

/** Public endpoints go without the session: the visitor is not logged in. */
export async function getPublicSchool(slug: string) {
  const { data } = await axios.get<PublicSchool>(
    `${getApiBaseUrl()}/public/schools/${encodeURIComponent(slug)}`,
  )
  return data
}

export async function requestTrial(slug: string, input: TrialRequestInput) {
  const { data } = await axios.post<{ ok: true }>(
    `${getApiBaseUrl()}/public/schools/${encodeURIComponent(slug)}/trial`,
    input,
  )
  return data
}

export async function getSchoolPage(dojoId: string) {
  const { data } = await api.get<SchoolPageSettings>(`/dojos/${dojoId}/page`)
  return data
}

export async function saveSchoolPage(dojoId: string, input: SchoolPageInput) {
  const { data } = await api.put<SchoolPageSettings>(`/dojos/${dojoId}/page`, input)
  return data
}

export async function listTrials(dojoId: string) {
  const { data } = await api.get<TrialRequest[]>(`/dojos/${dojoId}/trials`)
  return data
}

export async function setTrialStatus(dojoId: string, id: string, status: TrialStatus) {
  const { data } = await api.patch<TrialRequest>(`/dojos/${dojoId}/trials/${id}`, { status })
  return data
}

export async function deleteTrial(dojoId: string, id: string) {
  await api.delete(`/dojos/${dojoId}/trials/${id}`)
}
