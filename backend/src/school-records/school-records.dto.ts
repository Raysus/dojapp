import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
export class SchoolReportQuery {
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) from!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) until!: string;
  @IsOptional() @IsString() @MaxLength(64) slotId?: string;
  @IsOptional() @IsUUID() studentId?: string;
}
export class StudentContinuityDto {
  @IsIn(['PAUSE', 'WITHDRAWAL', 'RETURN']) kind!:
    'PAUSE' | 'WITHDRAWAL' | 'RETURN';
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) startDate!: string;
  @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) endDate?: string;
  @IsString() @MinLength(3) @MaxLength(500) reason!: string;
  @IsOptional() @IsUUID() expectedVersion?: string | null;
  @IsUUID() requestId!: string;
}
export class WithdrawPauseDto {
  @IsUUID() expectedVersion!: string;
}
