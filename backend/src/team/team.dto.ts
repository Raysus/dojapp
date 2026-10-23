import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class AddInstructorDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsEmail({}, { message: 'Revisa el correo.' })
  @MaxLength(160)
  email!: string;
}
