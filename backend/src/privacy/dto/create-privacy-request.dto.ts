import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export const PRIVACY_REQUEST_KINDS = [
  'acceso',
  'rectificacion',
  'cancelacion',
  'oposicion',
  'portabilidad',
  'limitacion',
  'otro',
] as const;

export class CreatePrivacyRequestDto {
  @IsIn(PRIVACY_REQUEST_KINDS)
  kind!: (typeof PRIVACY_REQUEST_KINDS)[number];

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  detail?: string;
}
