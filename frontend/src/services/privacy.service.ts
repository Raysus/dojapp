import { api } from '../api/axios'

export type PrivacyRequestInput = {
  kind: string
  name: string
  email: string
  detail?: string
}

export async function submitPrivacyRequest(body: PrivacyRequestInput) {
  const res = await api.post('/privacy/requests', body)
  return res.data as { id: string; createdAt: string }
}

export async function listPrivacyRequests() {
  const res = await api.get('/privacy/requests')
  return res.data as Array<{
    id: string
    kind: string
    name: string
    email: string
    detail: string | null
    status: string
    createdAt: string
    resolvedAt: string | null
  }>
}

export async function resolvePrivacyRequest(id: string) {
  const res = await api.patch(`/privacy/requests/${id}/resolve`)
  return res.data
}
