import { Transform } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { TrialStatus } from '@prisma/client';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const blankToNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const t = value.trim();
  return t === '' ? null : t;
};

const PHONE = /^\+?[\d\s()-]{8,20}$/;

export class SchoolPageDto {
  @IsBoolean()
  enabled!: boolean;

  @IsBoolean()
  trialOpen!: boolean;

  @IsOptional()
  @Transform(blankToNull)
  @IsString()
  @MaxLength(1200)
  about?: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @IsString()
  @MaxLength(160)
  address?: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @IsString()
  @MaxLength(80)
  city?: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_, v) => v !== null)
  @Matches(PHONE, {
    message:
      'El WhatsApp debe ser un número de teléfono, por ejemplo +56 9 1234 5678.',
  })
  whatsapp?: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_, v) => v !== null)
  @IsEmail({}, { message: 'El correo no es válido.' })
  @MaxLength(120)
  email?: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(120)
  instagram?: string | null;
}

export class TrialRequestDto {
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Escribe tu nombre.' })
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_, v) => v !== null)
  @IsEmail({}, { message: 'El correo no es válido.' })
  @MaxLength(120)
  email?: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_, v) => v !== null)
  @Matches(PHONE, { message: 'El teléfono no es válido.' })
  phone?: string | null;

  @IsBoolean()
  forChild!: boolean;

  @IsOptional()
  @IsInt()
  @Min(3)
  @Max(99)
  age?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsUUID()
  slotId?: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @IsString()
  @MaxLength(500)
  message?: string | null;

  @Equals(true, {
    message: 'Acepta el aviso de privacidad para enviar la solicitud.',
  })
  consent!: boolean;

  /** Honeypot: people never see it, bots fill it. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;
}

export class TrialStatusDto {
  @IsEnum(TrialStatus)
  status!: TrialStatus;
}
