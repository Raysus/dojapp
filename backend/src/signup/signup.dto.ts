import {
  Equals,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class SignupDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsEmail({}, { message: 'Revisa el correo.' })
  @MaxLength(160)
  email!: string;

  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres.' })
  @MaxLength(128)
  password!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  dojoName!: string;

  @IsUUID()
  styleId!: string;

  @Equals(true, {
    message:
      'Acepta los Términos, la Privacidad y el acuerdo con tu escuela para seguir.',
  })
  acceptTerms!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  planSlug?: string;
}

export class NewSchoolDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  dojoName!: string;

  @IsUUID()
  styleId!: string;

  @Equals(true, {
    message:
      'Acepta los Términos, la Privacidad y el acuerdo con tu escuela para seguir.',
  })
  acceptTerms!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  planSlug?: string;
}
