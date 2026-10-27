export type SurveyQuestion = {
  id: string;
  title: string;
  type: "CHOICE" | "TEXT";
  required: boolean;
  options: { id: string; label: string }[];
};
export type FamilySurvey = {
  id: string;
  title: string;
  description: string;
  status: "DRAFT" | "PUBLISHED" | "CLOSED" | "ARCHIVED";
  questions: SurveyQuestion[];
  closesOn: string | null;
  publishedAt: string | null;
  updatedAt: string;
  acceptingResponses: boolean;
  responseCount?: number;
  submittedAt?: string | null;
  notifyOnPublish?: boolean;
  reminderDaysBefore?: number | null;
  noticeChannels?: string[];
};
export type SurveyBoard = {
  eligible?: boolean;
  archivedTotal?: number;
  surveys: FamilySurvey[];
  privacyNote: string;
};
export type SurveyResults = {
  survey: FamilySurvey;
  privacyNote: string;
  responseCount: number;
  questions: (Omit<SurveyQuestion, "options"> & {
    answeredCount: number;
    visible: boolean;
    options: { id: string; label: string; count: number | null }[];
    comments: string[];
  })[];
};
export const surveyManagementPath = (dojoId: string) =>
  `/dojos/${dojoId}/management/surveys`;
export const familySurveysPath = (dojoId: string) =>
  `/dojos/${dojoId}/family-surveys`;
export type SurveyNoticeReport = {
  notifyOnPublish: boolean;
  reminderDaysBefore: number | null;
  noticeChannels: string[];
  counts: {
    kind: "PUBLISHED" | "REMINDER";
    channel: "EMAIL" | "PUSH";
    status: string;
    count: number;
  }[];
};
