import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateAbsenceNoticeDto {
  @IsOptional() @IsUUID() clientRequestId?: string;
  @IsOptional() @IsUUID() studentId?: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @IsOptional() @IsString() @MaxLength(64) slotId?: string;
  @IsString() @MinLength(3) @MaxLength(500) reason!: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) makeupDate?: string;
  @IsOptional() @IsString() @MaxLength(64) makeupSlotId?: string;
}

export class ReviewAbsenceNoticeDto {
  @IsIn(['JUSTIFIED', 'REJECTED']) status!: 'JUSTIFIED' | 'REJECTED';
  @IsOptional() @IsString() @MaxLength(280) note?: string;
}
