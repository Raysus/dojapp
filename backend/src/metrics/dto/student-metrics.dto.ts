export interface StudentMetrics {
  userId: string;
  name: string;
  grade: string | null;
  completed: number;
  total: number;
  percentage: number;
  lastActivity: Date | null;
  attendancePercentage: number;
  lastPresentAt: string | null;
  daysSincePresent: number | null;
  effectiveDaysSincePresent?: number | null;
  inactive: boolean;
  examCalled: boolean;
  readyForExam: boolean;
  stripes: number;
  maxStripes: number;
  /** null when the school set no requirement for the next grade. */
  requirementsMet: boolean | null;
  requirementGaps: string[];
}
