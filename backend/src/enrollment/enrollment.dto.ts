import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import { StudentAccessMode } from '@prisma/client';
import { CONSENT_VERSION } from '../consents/consents.catalog';
import { ConsentDecisionDto } from '../consents/dto/consent.dto';

export class EnrollmentDto {
  @IsString() @MinLength(2) @MaxLength(120) studentName!: string;
  @IsString() @MaxLength(20) studentRut!: string;
  @IsISO8601({ strict: true }) @MaxLength(10) birthDate!: string;
  @IsOptional() @IsEmail() @MaxLength(200) studentEmail?: string;
  @IsEnum(StudentAccessMode) accessMode!: StudentAccessMode;
  @IsString() @MinLength(2) @MaxLength(120) contactName!: string;
  @IsEmail() @MaxLength(200) contactEmail!: string;
  @IsString() @MinLength(8) @MaxLength(30) contactPhone!: string;
  @IsOptional() @IsString() @MaxLength(40) relation?: string;
  @IsBoolean() forChild!: boolean;
  @Equals(true) adultResponsible!: boolean;
  @IsString() @MinLength(2) @MaxLength(120) emergencyName!: string;
  @IsString() @MinLength(8) @MaxLength(30) emergencyPhone!: string;
  @IsOptional() @IsString() @MaxLength(1500) medicalNotes?: string;
  @IsArray()
  @ArrayMinSize(3)
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => ConsentDecisionDto)
  decisions!: ConsentDecisionDto[];
  @Equals(CONSENT_VERSION, {
    message: 'Las autorizaciones cambiaron. Recarga y revisa los textos.',
  })
  consentVersion!: string;
  @Equals(true) acceptTerms!: boolean;
  @IsOptional() @IsString() @MaxLength(200) website?: string;
}
export class EnrollmentTokenDto {
  @IsString() @MinLength(30) @MaxLength(128) token!: string;
}
export class EnrollmentSettingsDto {
  @IsBoolean() open!: boolean;
}
export class ReviewEnrollmentDto {
  @IsIn(['APPROVED', 'REJECTED']) status!: 'APPROVED' | 'REJECTED';
  @IsOptional() @IsUUID() gradeId?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
export class StudentAccessDto {
  @IsEnum(StudentAccessMode) accessMode!: StudentAccessMode;
  @IsISO8601({ strict: true }) @MaxLength(10) birthDate!: string;
  @IsOptional() @IsEmail() @MaxLength(200) email?: string;
  @IsOptional() @IsUUID() paymentGuardianId?: string;
}

export class EnrollmentStageDto {
  @IsIn(['NEW', 'DOCUMENTS', 'TRIAL', 'READY']) stage!:
    'NEW' | 'DOCUMENTS' | 'TRIAL' | 'READY';
  @IsOptional() @IsISO8601({ strict: true }) @MaxLength(10) trialDate?: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class DelegatedEnrollmentStageDto {
  @IsIn(['DOCUMENTS', 'TRIAL', 'READY'])
  stage!: 'DOCUMENTS' | 'TRIAL' | 'READY';

  @IsOptional()
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  trialDate?: string;

  @ValidateIf(
    (dto: DelegatedEnrollmentStageDto) => dto.expectedStageUpdatedAt !== null,
  )
  @IsISO8601({ strict: true })
  expectedStageUpdatedAt!: string | null;
}
