import { Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { InstructorCredentialStatus } from '@prisma/client';

export class UpdateInstructorCredentialDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  grade!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  discipline?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  awardingBody?: string;

  /** Null only for the first declaration. Every edit requires its current version. */
  @IsOptional()
  @IsUUID()
  expectedVersion?: string | null;
}

export class InstructorCredentialVersionDto {
  @IsUUID()
  expectedVersion!: string;
}

export class ReviewInstructorCredentialDto extends InstructorCredentialVersionDto {
  @IsIn(['VERIFIED', 'REUPLOAD'])
  status!: 'VERIFIED' | 'REUPLOAD';

  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  note!: string;
}

export class InstructorCredentialsQueryDto {
  @IsOptional()
  @IsEnum(InstructorCredentialStatus)
  status?: InstructorCredentialStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
