import type { Grade } from './grade';

export interface ExamCallInfo {
  called: boolean;
  calledAt?: string | null;
  targetGrade?: string | null;
  targetGradeId?: string | null;
  notes?: string | null;
}

export type ExamCallStatus = 'PENDING' | 'CANCELLED' | 'PASSED' | 'FAILED' | 'DEFERRED';

export interface GradeHistoryEntry {
  id: string;
  promotedAt: string;
  fromGrade: string | null;
  toGrade: string;
  promotedBy: string;
  viaExam: boolean;
}

export interface ExamHistoryEntry {
  id: string;
  status: ExamCallStatus;
  calledAt: string;
  resolvedAt: string | null;
  targetGrade: string | null;
  calledBy: string;
  resolvedBy: string | null;
  notes: string | null;
}

export interface StudentContent {
  contentId: string;
  completed: boolean;
}

export interface Student {
  id: string;
  name: string;
  email: string;
  grade?: Grade | null;
  studentContents: StudentContent[];
  examCall?: ExamCallInfo;
  gradeHistory?: GradeHistoryEntry[];
  examHistory?: ExamHistoryEntry[];
}
