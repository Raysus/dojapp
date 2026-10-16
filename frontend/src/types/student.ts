import type { ExamRubric } from '../platform/examRubric';
import type { Grade } from './grade';

export interface ExamCallInfo {
  id?: string;
  updatedAt?: string;
  rubric?: ExamRubric | null;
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
  certificateCode?: string | null;
  finalScore?: number | null;
}

export type ExamScores = Partial<Record<'kihon' | 'kata' | 'kumite' | 'attitude', number>>;

export interface ExamHistoryEntry {
  id: string;
  status: ExamCallStatus;
  calledAt: string;
  resolvedAt: string | null;
  targetGrade: string | null;
  calledBy: string;
  resolvedBy: string | null;
  notes: string | null;
  scores?: ExamScores | null;
  finalScore?: number | null;
  certificateCode?: string | null;
  certificateNumber?: number | null;
}

export interface StudentContent {
  contentId: string;
  completed: boolean;
}

export interface Student {
  id: string;
  name: string;
  email: string;
  rut?: string | null;
  /** Also in another school: the RUT can no longer be corrected from here. */
  rutLocked?: boolean;
  grade?: Grade | null;
  studentContents: StudentContent[];
  examCall?: ExamCallInfo;
  gradeHistory?: GradeHistoryEntry[];
  examHistory?: ExamHistoryEntry[];
}
