import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CallExamDto {
  @IsOptional()
  @IsUUID()
  targetGradeId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
