import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

export const AGREEMENT_MODES = [
  'PERCENT_OFF',
  'AMOUNT_OFF',
  'FIXED_PRICE',
] as const;
export type AgreementModeInput = (typeof AGREEMENT_MODES)[number];

export class FeeSettingsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  dueDay?: number;

  @IsOptional()
  @IsBoolean()
  autoDues?: boolean;
}

export class FeePlanDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  amountCents!: number;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class FeeAgreementDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @IsIn(AGREEMENT_MODES)
  mode!: AgreementModeInput;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  value!: number;
}

export class StudentFeeDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  planId?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  agreementId?: string | null;
}

export class GenerateDuesDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}$/)
  period?: string;
}
