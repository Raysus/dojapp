import { EnrollmentTokenDto } from '../enrollment/enrollment.dto';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
export class CycleWeekDto {
  @IsString() @MinLength(3) @MaxLength(500) focus!: string;
  @IsOptional() @IsUUID() planId?: string;
}
export class CycleDto {
  @IsString() @MinLength(3) @MaxLength(120) title!: string;
  @IsString() @MinLength(5) @MaxLength(1500) objective!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) startDate!: string;
  @IsUUID() slotId!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(26)
  @ValidateNested({ each: true })
  @Type(() => CycleWeekDto)
  weeks!: CycleWeekDto[];
}
export class CycleReviewDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(500) focus?: string;
  @IsOptional() @IsUUID() planId?: string | null;
  @IsBoolean() complete!: boolean;
  @IsString() @MaxLength(1000) note!: string;
  @IsString() @MaxLength(40) expectedUpdatedAt!: string;
}
export class StockDto {
  @IsOptional() @IsInt() @Min(0) @Max(10000) minimumAvailable?: number;
  @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) maintenanceDate?:
    | string
    | null;
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsString() @MinLength(2) @MaxLength(80) category!: string;
  @IsInt() @Min(0) @Max(10000) quantity!: number;
  @IsString() @MaxLength(500) note!: string;
  @IsOptional() @IsString() @MaxLength(40) expectedUpdatedAt?: string;
}
export class LoanDto {
  @IsUUID() studentId!: string;
  @IsInt() @Min(1) @Max(10000) quantity!: number;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) dueDate!: string;
  @IsString() @MinLength(3) @MaxLength(500) note!: string;
}
export class ReturnDto {
  @IsInt() @Min(1) @Max(10000) quantity!: number;
  @IsString() @MinLength(3) @MaxLength(500) note!: string;
  @IsString() @MaxLength(40) expectedReturned!: string;
}
export class BudgetDto {
  @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) month!: string;
  @IsIn(['INCOME', 'EXPENSE']) kind!: 'INCOME' | 'EXPENSE';
  @IsString() @MaxLength(40) category!: string;
  @IsInt() @Min(0) @Max(2000000000) plannedCents!: number;
  @IsString() @MaxLength(500) note!: string;
  @IsOptional() @IsString() @MaxLength(40) expectedUpdatedAt?: string;
}
export class DocumentReviewDto {
  @IsIn(['ACCEPTED', 'REUPLOAD']) status!: string;
  @IsString() @MaxLength(500) note!: string;
  @IsString() @MaxLength(40) expectedUpdatedAt!: string;
}
export class TrialBookingDto {
  @IsUUID() slotId!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) date!: string;
}
export class NoticePreferenceDto {
  @IsBoolean() emailOn!: boolean;
  @IsBoolean() pushOn!: boolean;
}
export class BroadcastDto {
  @IsOptional() @IsBoolean() retryFailures?: boolean;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ArrayUnique()
  @IsIn(['EMAIL', 'PUSH'], { each: true })
  channels!: string[];
}

export class RequirementDto {
  @IsOptional() @IsBoolean() forStudents?: boolean;
  @IsString() @MinLength(3) @MaxLength(100) title!: string;
  @IsBoolean() required!: boolean;
  @IsBoolean() expiryRequired!: boolean;
}
export class DocumentUploadDto extends EnrollmentTokenDto {
  @IsOptional() @IsUUID() requirementId?: string;
  @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) validUntil?: string;
}
export class PublicTrialDto extends EnrollmentTokenDto {
  @IsUUID() slotId!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) date!: string;
}
export class PublicTrialDateDto extends EnrollmentTokenDto {
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) date!: string;
}
export class TrialOffersDto {
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  slotIds!: string[];
}
export class TemplateDto {
  @IsString() @MinLength(3) @MaxLength(120) title!: string;
  @IsString() @MaxLength(100) audience!: string;
}
export class StockAlertsDto {
  @IsBoolean() enabled!: boolean;
}
