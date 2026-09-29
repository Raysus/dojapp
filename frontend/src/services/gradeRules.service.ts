import { api } from '../api/axios'

export type GradeRule = {
  gradeId: string
  name: string
  order: number
  minMonths: number | null
  minClasses: number | null
  minAge: number | null
  stripes: number
}

export type RequirementItem = {
  key: 'months' | 'classes' | 'age'
  required: number
  current: number | null
  met: boolean
}

export type GradeStatus = {
  currentGrade: { id: string; name: string } | null
  evaluation: {
    gradeId: string
    stripes: number
    maxStripes: number
    nextGrade: { id: string; name: string } | null
    since: string
    requirements: {
      configured: boolean
      met: boolean
      monthsInGrade: number
      classesInGrade: number
      age: number | null
      items: RequirementItem[]
      gaps: string[]
    } | null
  } | null
  stripeHistory: { id: string; stripe: number; awardedAt: string; awardedBy: string }[]
}

export type CertificateView = {
  code: string
  number: number | null
  studentName: string
  grade: string | null
  dojoName: string
  styleName: string | null
  organizationName: string | null
  issuedAt: string | null
  signedBy: string | null
}

export async function getGradeRules(dojoId: string) {
  const res = await api.get<GradeRule[]>(`/dojos/${dojoId}/grade-requirements`)
  return res.data
}

export async function saveGradeRules(
  dojoId: string,
  items: Array<Pick<GradeRule, 'gradeId' | 'minMonths' | 'minClasses' | 'minAge' | 'stripes'>>,
) {
  const res = await api.put<GradeRule[]>(`/dojos/${dojoId}/grade-requirements`, { items })
  return res.data
}

export async function getGradeStatus(dojoId: string, studentId: string) {
  const res = await api.get<GradeStatus>(`/dojos/${dojoId}/students/${studentId}/grade-status`)
  return res.data
}

export async function changeStripes(dojoId: string, studentId: string, delta: 1 | -1) {
  const res = await api.post<GradeStatus>(`/dojos/${dojoId}/students/${studentId}/stripes`, { delta })
  return res.data
}

export async function getCertificate(code: string) {
  const res = await api.get<CertificateView>(`/public/certificates/${encodeURIComponent(code)}`)
  return res.data
}
