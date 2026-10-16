import { api } from '../api/axios'
import type { ConsentKind } from '../legal/consents'

export type ConsentState = 'GRANTED' | 'DENIED' | 'PENDING' | 'STALE'

export type CurrentConsent = {
  kind: ConsentKind
  state: ConsentState
  granted: boolean | null
  version: string | null
  currentVersion: string
  decidedAt: string | null
  source: 'SELF' | 'STAFF' | 'GUARDIAN' | null
  signerName: string | null
  signerIsGuardian: boolean
}

export type ConsentDecision = { kind: ConsentKind; granted: boolean }

export type MyConsentBlock = {
  requiresGuardian?: boolean
  participation?: 'ACTIVE' | 'PENDING_CONSENTS' | 'SUSPENDED'
  dojoId: string
  dojoName: string
  consents: CurrentConsent[]
  pendingCount: number
}

export type DojoConsentStudent = {
  userId: string
  name: string
  email: string
  consents: Record<ConsentKind, CurrentConsent>
  pendingCount: number
  deniedCount: number
  complete: boolean
  canParticipate?: boolean
  canPublishImage: boolean
  canShareInternally: boolean
  lastDecisionAt: string | null
}

export type ConsentKindStats = {
  granted: number
  denied: number
  pending: number
  stale: number
  grantedRate: number
  answeredRate: number
}

export type DojoConsentOverview = {
  kinds: ConsentKind[]
  versions: Record<ConsentKind, string>
  students: DojoConsentStudent[]
  byKind: Record<ConsentKind, ConsentKindStats>
  kpis: {
    totalStudents: number
    completeStudents: number
    completionRate: number
    answerRate: number
    pendingStudents: number
    noPublicImage: number
    noInternalImage: number
    studentsWithDenials: number
    staleDecisions: number
    lastActivityAt: string | null
  }
  recent: Array<{
    id: string
    userId: string
    name: string
    kind: ConsentKind
    granted: boolean
    source: 'SELF' | 'STAFF' | 'GUARDIAN'
    signerName: string | null
    signerIsGuardian: boolean
    createdAt: string
  }>
}

export type StudentConsentHistory = {
  student: { id: string; name: string; email: string }
  current: CurrentConsent[]
  history: Array<{
    id: string
    kind: ConsentKind
    granted: boolean
    version: string
    source: 'SELF' | 'STAFF' | 'GUARDIAN'
    signerName: string | null
    signerIsGuardian: boolean
    note: string | null
    textSnapshot?: string | null
    recordedBy: string | null
    createdAt: string
  }>
}

type SignerFields = { signerName?: string; signerIsGuardian?: boolean }

export const getMyConsents = async (): Promise<MyConsentBlock[]> => {
  const res = await api.get<MyConsentBlock[]>('/students/me/consents')
  return res.data
}

export const saveMyConsents = async (
  body: { dojoId: string; decisions: ConsentDecision[] } & SignerFields,
): Promise<MyConsentBlock | null> => {
  const res = await api.post<MyConsentBlock | null>('/students/me/consents', body)
  return res.data
}

export const getDojoConsents = async (dojoId: string): Promise<DojoConsentOverview> => {
  const res = await api.get<DojoConsentOverview>(`/dojos/${dojoId}/consents`)
  return res.data
}

export const getStudentConsents = async (
  dojoId: string,
  studentId: string,
): Promise<StudentConsentHistory> => {
  const res = await api.get<StudentConsentHistory>(`/dojos/${dojoId}/consents/${studentId}`)
  return res.data
}

export const recordStudentConsents = async (
  dojoId: string,
  studentId: string,
  body: { decisions: ConsentDecision[]; note?: string } & SignerFields,
): Promise<StudentConsentHistory> => {
  const res = await api.post<StudentConsentHistory>(
    `/dojos/${dojoId}/consents/${studentId}`,
    body,
  )
  return res.data
}
