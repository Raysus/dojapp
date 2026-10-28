import { api } from "../api/axios";
export type TheoryQuestion = {
  id: string;
  text: string;
  options: string[];
  correctIndex: number;
};
export type TheoryContent = {
  title: string;
  minimumPercent: number;
  maxAttempts: number;
  daysToComplete: number;
  questions: TheoryQuestion[];
  randomizeQuestions?: boolean;
  randomizeOptions?: boolean;
  questionCount?: number;
};
export type TheorySettings = {
  enabled: boolean;
  grades: {
    id: string;
    name: string;
    questionnaire: {
      id: string;
      version: number;
      required: boolean;
      content: TheoryContent;
    } | null;
  }[];
};
export type TheoryAttempt = {
  id: string;
  number: number;
  answers: Record<string, number>;
  score: number | null;
  passed: boolean | null;
  supervised: boolean;
  submittedAt: string | null;
  updatedAt: string;
  submittedById?: string;
};
export type TheoryCall = {
  id: string;
  status: string;
  calledAt: string;
  required: boolean;
  deadline: string | null;
  targetGrade: string | null;
  questionnaire: {
    title: string;
    minimumPercent: number;
    maxAttempts: number;
    questions: Omit<TheoryQuestion, "correctIndex">[];
  } | null;
  attempts: TheoryAttempt[];
};
export type TheoryStudent = {
  canAnswer: boolean;
  staff: boolean;
  calls: TheoryCall[];
};
const base = (dojoId: string) => `/dojos/${dojoId}/exam-theory`;
export const getTheorySettings = async (dojoId: string) =>
  (await api.get<TheorySettings>(`${base(dojoId)}/settings`)).data;
export const setTheoryEnabled = async (dojoId: string, enabled: boolean) =>
  (await api.put(`${base(dojoId)}/settings`, { enabled })).data;
export const saveTheoryQuestionnaire = async (
  dojoId: string,
  gradeId: string,
  data: {
    required: boolean;
    expectedVersion: number | null;
    content: TheoryContent;
  },
) => (await api.put(`${base(dojoId)}/questionnaires/${gradeId}`, data)).data;
export const getStudentTheory = async (dojoId: string, studentId: string) =>
  (await api.get<TheoryStudent>(`${base(dojoId)}/students/${studentId}`)).data;
export const startTheoryAttempt = async (
  dojoId: string,
  studentId: string,
  callId: string,
) =>
  (
    await api.post<{ attemptId: string }>(
      `${base(dojoId)}/students/${studentId}/calls/${callId}/attempts`,
    )
  ).data;
export const saveTheoryAttempt = async (
  dojoId: string,
  studentId: string,
  attemptId: string,
  data: { answers: Record<string, number>; expectedUpdatedAt: string },
  submit: boolean,
) =>
  (
    await api.request<{
      submitted: boolean;
      updatedAt?: string;
      score: number | null;
      passed: boolean | null;
    }>({
      method: submit ? "post" : "put",
      url: `${base(dojoId)}/students/${studentId}/attempts/${attemptId}${submit ? "/submit" : ""}`,
      data,
    })
  ).data;
