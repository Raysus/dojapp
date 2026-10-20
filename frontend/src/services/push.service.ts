import { api } from '../api/axios'

export type PushState = {
  configured: boolean
  publicKey: string | null
  classOn: boolean
  examOn: boolean
  feeOn: boolean
  consentOn?: boolean
  reminderDays?: number
  subscribed: boolean
  fcm?: boolean
}

export async function getPushState() {
  const { data } = await api.get<PushState>('/push/me')
  return data
}

export async function savePushPreferences(input: {
  classOn: boolean
  examOn: boolean
  feeOn: boolean
  consentOn?: boolean
  reminderDays?: number
}) {
  const { data } = await api.put<PushState>('/push/me', input)
  return data
}

export async function savePushDevice(input: {
  endpoint: string
  p256dh: string
  auth: string
  kind?: 'web' | 'fcm'
}) {
  await api.put('/push/devices', input)
}

export async function clearPushDevices() {
  await api.delete('/push/devices')
}
