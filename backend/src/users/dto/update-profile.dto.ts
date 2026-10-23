import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const PHONE = /^$|^\+?[0-9 ()-]{6,20}$/;

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  /** Required only when the email changes. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  currentPassword?: string;

  /** Empty string clears the field. */
  @IsOptional()
  @IsString()
  @Matches(PHONE, {
    message: 'Escribe el teléfono con números, por ejemplo +56 9 1234 5678',
  })
  phone?: string;

  @IsOptional()
  @IsString()
  @Matches(/^$|^\d{4}-\d{2}-\d{2}$/, {
    message: 'Fecha de nacimiento inválida',
  })
  birthDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  commune?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  emergencyName?: string;

  @IsOptional()
  @IsString()
  @Matches(PHONE, { message: 'Escribe el teléfono de emergencia con números' })
  emergencyPhone?: string;
}

export class UpdateAvatarDto {
  @IsString()
  @MaxLength(120_000)
  dataUrl!: string;
}
