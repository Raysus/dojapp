import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator'

export const EXAM_RESULTS = ['PASSED', 'FAILED', 'DEFERRED'] as const
export type ExamResult = (typeof EXAM_RESULTS)[number]

export class ResolveExamDto {
  @IsIn(EXAM_RESULTS)
  result: ExamResult

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string
}
