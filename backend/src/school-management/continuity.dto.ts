import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
export class CopyBudgetDto {
  @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) sourceMonth!: string;
  @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) targetMonth!: string;
}
export class CareCaseDto {
  @IsIn(['OPEN', 'WATCHING', 'RESOLVED']) status!: string;
  @IsOptional() @IsUUID() ownerId?: string | null;
  @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) nextContactDate?:
    | string
    | null;
  @IsString() @MinLength(3) @MaxLength(1000) actionNote!: string;
  @IsOptional() @IsIn(['RETURNED', 'PAUSED', 'LEFT', 'OTHER']) outcome?:
    | string
    | null;
  @IsOptional() @IsString() @MaxLength(40) expectedUpdatedAt?: string;
  @IsOptional() @IsString() @MaxLength(500) contactNote?: string;
}
export class StudentDocumentUploadDto {
  @IsUUID() requirementId!: string;
  @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) validUntil?: string;
}
export class StudentDocumentReviewDto {
  @IsIn(['ACCEPTED', 'REUPLOAD']) status!: string;
  @IsString() @MaxLength(500) note!: string;
  @IsString() @MaxLength(40) expectedUpdatedAt!: string;
}
export class EnabledDto {
  @IsBoolean() enabled!: boolean;
}
export class ChangeGroupDto {
  @IsUUID() fromSlotId!: string;
  @IsUUID() toSlotId!: string;
  @IsString() @MinLength(3) @MaxLength(500) reason!: string;
}
export class ReviewGroupDto {
  @IsIn(['APPROVED', 'REJECTED']) status!: string;
  @IsString() @MinLength(3) @MaxLength(500) note!: string;
  @IsString() @MaxLength(40) expectedUpdatedAt!: string;
}
