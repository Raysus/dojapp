import { api } from "../api/axios";
export const familyError = (e: unknown) => {
  const v = e as { response?: { data?: { message?: string | string[] } } };
  const m = v.response?.data?.message;
  return Array.isArray(m)
    ? m.join(". ")
    : m ||
        "No se pudo completar la operación. Revisa tu conexión e inténtalo de nuevo.";
};
export type FamilyCharge = {
  id: string;
  title: string;
  period: string | null;
  status: string;
  amountCents: number;
  paidCents: number;
  discountCents: number;
  canAdjust: boolean;
  canPayOnline?: boolean;
  openCheckout?: { id: string; url: string } | null;
  history: Array<{
    kind: string;
    amountCents: number;
    reason: string;
    createdAt: string;
  }>;
};
export type FamilySummary = {
  balance: number;
  children: Array<{
    id: string;
    name: string;
    balance: number;
    paymentResponsible: boolean;
    charges: FamilyCharge[];
  }>;
};
export type ReportStats = {
  recorded: number;
  present: number;
  late: number;
  promotions: Array<{ date: string; grade: string }>;
  capturedAt: string;
};
export type FamilyReport = {
  id: string;
  period: string;
  summary: string;
  goals: string;
  snapshot: ReportStats;
  publishedAt: string | null;
  updatedAt?: string;
};
export type ReportDraft = { report: FamilyReport | null; preview: ReportStats };
export const money = (n: number) =>
  n.toLocaleString("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0,
  });
export const readFamily = (dojoId: string, guardianId?: string) =>
  api
    .get<FamilySummary>(
      guardianId
        ? `/dojos/${dojoId}/families/${guardianId}/payments`
        : `/family-operations/payments/${dojoId}`,
    )
    .then((r) => r.data);
export const reportPath = (d: string, s: string) =>
  `/dojos/${d}/students/${s}/family-report`;
