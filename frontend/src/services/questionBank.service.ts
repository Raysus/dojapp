import { api } from "../api/axios";
import type { TheoryQuestion } from "./examTheory.service";

export type BankQuestion = TheoryQuestion & {
  gradeId: string | null;
  version: string;
  updatedAt: string;
};
export type BankQuestionInput = Omit<TheoryQuestion, "id"> & {
  gradeId: string | null;
};
const base = (dojoId: string) => `/dojos/${dojoId}/exam-theory/question-bank`;
export const readQuestionBank = async (dojoId: string, gradeId: string) =>
  (
    await api.get<{ questions: BankQuestion[]; total: number; limit: number }>(
      base(dojoId),
      { params: { gradeId } },
    )
  ).data;
export const createBankQuestion = async (
  dojoId: string,
  input: BankQuestionInput,
) => (await api.post<BankQuestion>(base(dojoId), input)).data;
export const updateBankQuestion = async (
  dojoId: string,
  id: string,
  input: BankQuestionInput,
  expectedVersion: string,
) =>
  (
    await api.patch<BankQuestion>(`${base(dojoId)}/${id}`, {
      ...input,
      expectedVersion,
    })
  ).data;
export const archiveBankQuestion = async (
  dojoId: string,
  id: string,
  expectedVersion: string,
) =>
  (await api.post(`${base(dojoId)}/${id}/archive`, { expectedVersion })).data;
export const saveQuestionsToBank = async (
  dojoId: string,
  gradeId: string,
  questions: TheoryQuestion[],
) =>
  (
    await api.post<{ added: number; skipped: number }>(
      `${base(dojoId)}/import`,
      {
        gradeId,
        questions: questions.map(({ text, options, correctIndex }) => ({
          text,
          options,
          correctIndex,
        })),
      },
    )
  ).data;
export const sampleQuestionBank = async (
  dojoId: string,
  gradeId: string,
  count: number,
) =>
  (
    await api.post<{ questions: TheoryQuestion[] }>(`${base(dojoId)}/sample`, {
      gradeId,
      count,
    })
  ).data;
