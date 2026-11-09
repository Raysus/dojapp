import { api } from '../api/axios'

export type PublicBillingPlan = {
  id?: string
  slug: string
  name: string
  description: string | null
  maxActiveStudents: number | null
  priceCents: number
  currency: string
  requiresQuote: boolean
  highlighted: boolean
  features: string[]
}

export type BillingUsage = {
  dojoId: string
  planId: string
  planSlug: string
  planName: string
  priceCents: number
  agreedAmountCents?: number | null
  currency: string
  requiresQuote: boolean
  used: number
  cap: number | null
  atCap: boolean
  status: 'ACTIVE' | 'PAST_DUE' | 'CANCELLED'
  capabilities?: Array<'exam_readiness_stats' | 'multi_dojo'>
  provider?: 'NONE' | 'MERCADOPAGO' | 'TRANSBANK'
  nextChargeAt?: string | null
  endsAt?: string | null
  payerEmail?: string | null
  onlinePayments?: boolean
}

export type PlanCharge = {
  id: string
  amountCents: number
  currency: string
  status: string
  paymentStatus: string | null
  chargedAt: string | null
  createdAt: string
}

export type BillingInquiryInput = {
  name: string
  dojoName: string
  email: string
  style?: string
  planSlug: string
  message?: string
}

export type AdminDojoBilling = {
  id: string
  name: string
  style: { name: string } | null
  subscription: {
    status: string
    provider?: string
    nextChargeAt?: string | null
    endsAt?: string | null
    plan: {
      id: string
      slug: string
      name: string
      maxActiveStudents: number | null
      priceCents: number
      requiresQuote: boolean
    }
  } | null
  _count: { memberships: number }
}

export async function listPublicPlans() {
  const res = await api.get('/billing/plans')
  return res.data as PublicBillingPlan[]
}

export async function getPublicPaymentFee() {
  const res = await api.get<{ feePercent: number }>('/billing/payment-fee')
  return res.data.feePercent
}

export async function submitBillingInquiry(body: BillingInquiryInput) {
  const res = await api.post('/billing/inquiries', body)
  return res.data
}

export async function getDojoBilling(dojoId: string) {
  const res = await api.get(`/dojos/${dojoId}/billing`)
  return res.data as BillingUsage
}

export async function startPlanCheckout(dojoId: string, planSlug: string, payerEmail: string, expectedPriceCents: number) {
  const res = await api.post(`/dojos/${dojoId}/billing/checkout`, { planSlug, payerEmail, expectedPriceCents })
  return res.data as { url: string }
}

export async function syncDojoBilling(dojoId: string) {
  const res = await api.post(`/dojos/${dojoId}/billing/sync`)
  return res.data as BillingUsage
}

export async function cancelPlanSubscription(dojoId: string) {
  const res = await api.post(`/dojos/${dojoId}/billing/cancel`)
  return res.data as BillingUsage
}

export async function listPlanCharges(dojoId: string) {
  const res = await api.get(`/dojos/${dojoId}/billing/charges`)
  return res.data as PlanCharge[]
}

export async function listAdminBillingDojos() {
  const res = await api.get('/admin/billing/dojos')
  return res.data as AdminDojoBilling[]
}

export async function listAdminBillingInquiries() {
  const res = await api.get('/admin/billing/inquiries')
  return res.data as Array<{
    id: string
    name: string
    dojoName: string
    email: string
    style: string | null
    planSlug: string
    message: string | null
    createdAt: string
  }>
}

export type AdminDemoLead = {
  id: string
  email: string
  name: string
  dojoName: string | null
  contactOk: boolean
  lastRole: string
  visits: number
  createdAt: string
  lastVisitAt: string
}

export async function listAdminDemoLeads() {
  const res = await api.get('/admin/demo/leads')
  return res.data as AdminDemoLead[]
}

export async function assignDojoPlan(dojoId: string, planId: string) {
  const res = await api.patch(`/admin/billing/dojos/${dojoId}`, { planId })
  return res.data
}

export async function listAdminPlans() {
  const res = await api.get('/admin/billing/plans')
  return res.data as PublicBillingPlan[]
}
