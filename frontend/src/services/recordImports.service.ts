import { api } from '../api/axios'

export type HistoricalRow = {
  line: number; date: string; rut?: string; email?: string; studentId?: string;
  slotId?: string; present?: boolean; late?: boolean; amountCents?: number;
  reference?: string; title?: string; category?: 'mensualidad' | 'inscripcion' | 'examen' | 'tienda' | 'otro_ingreso'; period?: string;
}
export type BankRow = { line: number; date: string; reference: string; amountCents: number; description?: string }
export type ReviewRow = {
  line: number; date: string; status: 'READY' | 'EXISTING' | 'DUPLICATE' | 'ERROR';
  problems: string[]; studentId?: string; studentName?: string; targetId?: string;
  reference?: string; amountCents?: number;
}
export type ImportPreview = {
  rows: ReviewRow[]; readyCount: number; existingCount: number; duplicateCount: number;
  errorCount: number; canConfirm: boolean; previewToken: string | null;
}
export type BankCharge = { id: string; title: string; studentName: string | null; amountCents: number; updatedAt: string }
export type BankPreview = ImportPreview & { charges: BankCharge[] }
export type ImportReceipt = { id: string | null; count: number; repeated: boolean }
export type ImportBatch = { id: string; kind: 'HISTORY_ATTENDANCE' | 'HISTORY_PAYMENT' | 'BANK'; createdAt: string; count: number }
export type BankSelection = { line: number; entryId: string; expectedAmountCents: number; expectedUpdatedAt: string }
const path = (dojo: string) => `/dojos/${dojo}/record-imports`
export const listImportBatches = async (dojo: string) => (await api.get<ImportBatch[]>(`${path(dojo)}/batches`)).data
export const previewHistory = async (dojo: string, kind: 'ATTENDANCE' | 'PAYMENT', rows: HistoricalRow[]) =>
  (await api.post<ImportPreview>(`${path(dojo)}/history/preview`, { kind, rows })).data
export const confirmHistory = async (dojo: string, kind: 'ATTENDANCE' | 'PAYMENT', rows: HistoricalRow[], previewToken: string) =>
  (await api.post<ImportReceipt>(`${path(dojo)}/history/confirm`, { kind, rows, previewToken })).data
export const previewBank = async (dojo: string, rows: BankRow[]) =>
  (await api.post<BankPreview>(`${path(dojo)}/bank/preview`, { rows })).data
export const confirmBank = async (dojo: string, rows: BankRow[], previewToken: string, selections: BankSelection[]) =>
  (await api.post<ImportReceipt>(`${path(dojo)}/bank/confirm`, { rows, previewToken, selections })).data

export type BankAmountAllocation=BankSelection & {amountCents:number}
export const confirmBankAllocations=async(dojo:string,rows:BankRow[],previewToken:string,selections:BankAmountAllocation[])=>(await api.post<ImportReceipt & {allocations:number}>(`${path(dojo)}/bank/allocate`,{rows,previewToken,selections})).data
