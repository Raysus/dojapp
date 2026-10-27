import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
export class SaveFunctionDto {
  @IsEmail() email!: string;
  @IsIn(['COORDINATOR', 'AUDITOR', 'TOURNAMENT_JUDGE']) kind!:
    'COORDINATOR' | 'AUDITOR' | 'TOURNAMENT_JUDGE';
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) startDate!: string;
  @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) endDate?: string | null;
  @IsOptional() @IsUUID() tournamentId?: string | null;
  @IsOptional() @IsString() @MaxLength(40) tatami?: string | null;
  @IsOptional() @IsUUID() expectedVersion?: string | null;
}
export class FunctionVersionDto {
  @IsUUID() expectedVersion!: string;
}
export class QuickRecordDto {
  @IsUUID() requestId!: string;
  @IsUUID() studentId!: string;
  @IsIn(['OBSERVATION', 'JUSTIFICATION']) kind!:
    'OBSERVATION' | 'JUSTIFICATION';
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) date!: string;
  @IsOptional() @IsUUID() slotId?: string;
  @IsString() @MaxLength(500) note!: string;
}
export class JudgeResultDto {
  @IsUUID() requestId!: string;
  @IsInt() @Min(0) expectedVersion!: number;
  @IsUUID() winnerEntryId!: string;
  @IsString() @MaxLength(200) note!: string;
}
