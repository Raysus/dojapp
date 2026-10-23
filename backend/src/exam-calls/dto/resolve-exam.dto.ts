import { Type } from 'class-transformer';
import {
  IsUUID,
  IsISO8601,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const EXAM_RESULTS = ['PASSED', 'FAILED', 'DEFERRED'] as const;
export type ExamResult = (typeof EXAM_RESULTS)[number];

export class ExamScoresDto {
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(7)
  kihon?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(7)
  kata?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(7)
  kumite?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(7)
  attitude?: number;
}

export class ResolveExamDto {
  @IsOptional()
  @IsUUID()
  callId?: string;

  @IsOptional()
  @IsUUID()
  requestId?: string;

  @IsOptional()
  @IsISO8601()
  expectedUpdatedAt?: string;

  @IsIn(EXAM_RESULTS)
  result!: ExamResult;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => ExamScoresDto)
  scores?: ExamScoresDto;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(7)
  finalScore?: number;
}
