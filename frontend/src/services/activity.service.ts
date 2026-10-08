import { api } from '../api/axios'

export type ActivityEvent = {
  id: string
  action: string
  entity: string
  entityId: string | null
  summary: string
  createdAt: string
  actor: { id: string; name: string } | null
}

export async function listActivity(dojoId: string) {
  return (await api.get<ActivityEvent[]>(`/dojos/${dojoId}/activity`)).data
}
