import { api } from '../api/axios'
import type { LedgerStatus } from './finance.service'

export type FeeAgreementMode = 'PERCENT_OFF' | 'AMOUNT_OFF' | 'FIXED_PRICE'

export type FeePlan = {
  id: string
  name: string
  description: string | null
  amountCents: number
  isDefault: boolean
}

export type FeeAgreement = {
  id: string
  name: string
  description: string | null
  mode: FeeAgreementMode
  value: number
  label: string
}

export type FeeSettings = { dueDay: number; autoDues: boolean; duesFrom: string | null }

export type StudentFeeRow = {
  userId: string
  name: string
  planId: string | null
  agreementId: string | null
  amountCents: number | null
  dueStatus: LedgerStatus | null
}

export type FeesOverview = {
  settings: FeeSettings
  configured: boolean
  plans: FeePlan[]
  agreements: FeeAgreement[]
  period: string
  periodLabel: string
  students: StudentFeeRow[]
}

export type FeePlanInput = { name: string; description?: string; amountCents: number; isDefault?: boolean }
export type FeeAgreementInput = { name: string; description?: string; mode: FeeAgreementMode; value: number }

export type MyFee = {
  canPay?: boolean;
  canManageMandate?: boolean;
  dojoId: string;
  dojoName: string;
  plan: { name: string; amountCents: number } | null;
  agreement: { name: string; label: string } | null;
  amountCents: number | null;
  dueDay: number;
  onlinePayment?: boolean;
  paymentProviders?: Array<'MERCADOPAGO' | 'TUU'>;
  tuuTestMode?: boolean;
  autoPayAvailable?: boolean;
  autoPay?: {
    id: string;
    status: "PENDING" | "AUTHORIZED";
    amountCents: number;
  } | null;
  dues: Array<{
    id: string
    period: string | null
    receipt?: { reference: string; provider: string; paidAt: string } | null
    label: string
    amountCents: number
    status: LedgerStatus
    dueOn: string | null
    overdue: boolean
  }>
}

const base = (dojoId: string) => `/dojos/${dojoId}/fees`

export async function getFees(dojoId: string) {
  return (await api.get<FeesOverview>(base(dojoId))).data
}

export async function getFeesStatus(dojoId: string) {
  return (await api.get<{ configured: boolean }>(`${base(dojoId)}/status`)).data
}

export async function updateFeeSettings(dojoId: string, body: Partial<Omit<FeeSettings, 'duesFrom'>>) {
  return (await api.patch<FeeSettings>(`${base(dojoId)}/settings`, body)).data
}

export async function createFeePlan(dojoId: string, body: FeePlanInput) {
  return (await api.post<FeePlan>(`${base(dojoId)}/plans`, body)).data
}

export async function updateFeePlan(dojoId: string, planId: string, body: FeePlanInput) {
  return (await api.patch<FeePlan>(`${base(dojoId)}/plans/${planId}`, body)).data
}

export async function deleteFeePlan(dojoId: string, planId: string) {
  await api.delete(`${base(dojoId)}/plans/${planId}`)
}

export async function createFeeAgreement(dojoId: string, body: FeeAgreementInput) {
  return (await api.post<FeeAgreement>(`${base(dojoId)}/agreements`, body)).data
}

export async function updateFeeAgreement(dojoId: string, agreementId: string, body: FeeAgreementInput) {
  return (await api.patch<FeeAgreement>(`${base(dojoId)}/agreements/${agreementId}`, body)).data
}

export async function deleteFeeAgreement(dojoId: string, agreementId: string) {
  await api.delete(`${base(dojoId)}/agreements/${agreementId}`)
}

export async function assignStudentFee(
  dojoId: string,
  studentId: string,
  body: { planId?: string | null; agreementId?: string | null },
) {
  return (
    await api.put<{ planId: string | null; agreementId: string | null; amountCents: number | null }>(
      `${base(dojoId)}/students/${studentId}`,
      body,
    )
  ).data
}

export async function generateDues(dojoId: string, period?: string) {
  return (await api.post<{ period: string; created: number }>(`${base(dojoId)}/dues`, period ? { period } : {}))
    .data
}

export async function getMyFees() {
  return (await api.get<MyFee[]>('/students/me/fees')).data
}

export type PaymentAccount = {
  enabled: boolean
  feePercent: number
  account: { nickname: string | null; connectedAt: string } | null
}

export type FeeCheckoutResult = {
  provider?: 'MERCADOPAGO' | 'TUU';
  testMode?: boolean;
  reference?: string;
  title?: string;
  familyReturn?: { studentId: string; dojoId: string } | null;
  familySummaryDojoId?: string;
  allocations?: Array<{ id: string; studentName: string; title: string; amountCents: number }>;
  status: "PENDING" | "PAID" | "FAILED";
  paymentStatus: string | null;
  amountCents: number;
  period: string | null;
};

export async function getPaymentAccount(dojoId: string) {
  return (await api.get<PaymentAccount>(`/dojos/${dojoId}/payments/account`)).data
}

export async function connectPaymentAccount(dojoId: string) {
  return (await api.post<{ url: string }>(`/dojos/${dojoId}/payments/account/connect`)).data
}

export async function disconnectPaymentAccount(dojoId: string) {
  return (await api.delete<PaymentAccount>(`/dojos/${dojoId}/payments/account`)).data
}

export async function startFeeCheckout(entryId: string, provider: 'MERCADOPAGO' | 'TUU' = 'MERCADOPAGO', phone?: string) {
  return (await api.post<{ url: string }>(`/payments/fees/${entryId}/checkout`, { provider, ...(phone ? { phone } : {}) })).data
}

export async function startFeeMandate(dojoId: string, studentId: string) {
  return (await api.post<{ url: string }>(`/payments/fees/${dojoId}/${studentId}/mandate`)).data
}

export async function cancelFeeMandate(dojoId: string, studentId: string) {
  await api.delete(`/payments/fees/${dojoId}/${studentId}/mandate`)
}

export async function syncFeeMandate(mandateId: string) {
  return (
    await api.post<{
      status: "PENDING" | "AUTHORIZED" | "CANCELLED";
      amountCents: number;
      familyReturn?: { studentId: string; dojoId: string } | null;
    }>(`/payments/mandates/${mandateId}/sync`)
  ).data;
}

export async function syncFeeCheckout(checkoutId: string) {
  return (await api.post<FeeCheckoutResult>(`/payments/checkouts/${checkoutId}/sync`)).data
}

export type TuuAccount = {
  account: { accountId: string; environment: 'sandbox' | 'production'; enabled: boolean; updatedAt: string } | null
}
export async function getTuuAccount(dojoId: string) {
  return (await api.get<TuuAccount>(`/dojos/${dojoId}/payments/tuu`)).data
}
export async function configureTuuAccount(dojoId: string, body: { accountId: string; secret?: string; environment: 'sandbox' | 'production'; enabled: boolean }) {
  return (await api.post<TuuAccount>(`/dojos/${dojoId}/payments/tuu`, body)).data
}

export type TuuAttempt = {
  id: string
  status: 'PENDING' | 'PAID' | 'FAILED'
  paymentStatus: string | null
  amountCents: number
  testMode: boolean
  createdAt: string
  entry: { title: string }
  payer: { name: string | null } | null
}
export async function getTuuAttempts(dojoId: string) {
  return (await api.get<TuuAttempt[]>(`/dojos/${dojoId}/payments/tuu/attempts`)).data
}
export async function closeTuuSimulation(dojoId: string, checkoutId: string) {
  return (await api.post<{ ok: boolean }>(`/dojos/${dojoId}/payments/tuu/attempts/${checkoutId}/close-simulation`)).data
}

export async function getPaymentReconciliation(dojoId: string) {
  return (await api.get<Array<{ id: string; status: string; paymentStatus: string | null }>>(`/dojos/${dojoId}/payments/reconciliation`)).data;
}
