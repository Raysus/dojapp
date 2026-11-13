import { api } from '../api/axios'

export type LedgerKind = 'INCOME' | 'EXPENSE'
export type LedgerStatus = 'PENDING' | 'PAID' | 'CANCELLED'
export type FinanceScope = 'dojo' | 'organization'

export type LedgerCategory = { id: string; label: string }

export type LedgerEntry = {
  id: string
  kind: LedgerKind
  status: LedgerStatus
  category: string
  categoryLabel: string
  title: string
  note: string | null
  amountCents: number
  currency: string
  occurredOn: string
  dueOn: string | null
  paidOn: string | null
  overdue: boolean
  dojo: { id: string; name: string }
}

export type FinanceNotice = { tone: 'warning' | 'info'; title: string; text: string }

export type ForecastAmounts = { incomeCents: number; expenseCents: number; netCents: number }

export type FinanceForecast = {
  scope: FinanceScope
  from: string
  until: string
  scheduled: ForecastAmounts
  overdue: ForecastAmounts
  undated: ForecastAmounts
  days: Array<ForecastAmounts & { date: string }>
}

export type FinanceSummary = {
  scope: FinanceScope
  dojo: { id: string; name: string }
  organization: { id: string; name: string } | null
  month: string
  kpis: {
    incomePaidCents: number
    expensePaidCents: number
    balanceCents: number
    pendingIncomeCents: number
    pendingExpenseCents: number
    overdueCount: number
    overdueCents: number
    students: number
    studentCap: number | null
    pendingExams: number
    attendanceAvg: number
  }
  plan: {
    name: string
    priceCents: number
    currency: string
    requiresQuote: boolean
    status: string
    nextChargeOn: string | null
  }
  notices: FinanceNotice[]
  upcoming: Array<{
    id: string
    title: string
    kind: LedgerKind
    amountCents: number
    dueOn: string
    overdue: boolean
  }>
}

export type CreateLedgerInput = {
  studentId?: string
  kind: LedgerKind
  category: string
  title: string
  note?: string
  amountCents: number
  occurredOn?: string
  dueOn?: string
  paid?: boolean
}

type Query = { scope?: FinanceScope; month?: string; kind?: LedgerKind }

function params(query: Query) {
  return {
    params: {
      ...(query.scope ? { scope: query.scope } : {}),
      ...(query.month ? { month: query.month } : {}),
      ...(query.kind ? { kind: query.kind } : {}),
    },
  }
}

export async function getFinanceSummary(dojoId: string, query: Query = {}) {
  const res = await api.get(`/dojos/${dojoId}/finance`, params(query))
  return res.data as FinanceSummary
}

export async function getFinanceForecast(dojoId: string, scope: FinanceScope) {
  return (await api.get<FinanceForecast>(`/dojos/${dojoId}/finance/forecast`, { params: { scope } })).data
}

export async function getFinanceCatalog(dojoId: string) {
  const res = await api.get(`/dojos/${dojoId}/finance/catalog`)
  return res.data as { income: LedgerCategory[]; expense: LedgerCategory[] }
}

export async function listFinanceEntries(dojoId: string, query: Query = {}) {
  const res = await api.get(`/dojos/${dojoId}/finance/entries`, params(query))
  return res.data as { month: string; scope: FinanceScope; items: LedgerEntry[] }
}

export async function createFinanceEntry(dojoId: string, body: CreateLedgerInput) {
  const res = await api.post(`/dojos/${dojoId}/finance/entries`, body)
  return res.data as LedgerEntry
}

export async function updateFinanceEntry(
  dojoId: string,
  entryId: string,
  body: { status?: LedgerStatus },
) {
  const res = await api.patch(`/dojos/${dojoId}/finance/entries/${entryId}`, body)
  return res.data as LedgerEntry
}

export async function deleteFinanceEntry(dojoId: string, entryId: string) {
  const res = await api.delete(`/dojos/${dojoId}/finance/entries/${entryId}`)
  return res.data as { ok: boolean }
}
