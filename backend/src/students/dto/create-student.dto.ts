import { IsEmail, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class CreateStudentDto {
  @IsEmail()
  email: string;

  @IsOptional()
  @MinLength(6)
  password?: string;

  @IsString()
  name: string;

  @IsString()
  @MaxLength(20)
  rut: string;

  @IsUUID()
  gradeId: string;
}

export class SetStudentRutDto {
  @IsString()
  @MaxLength(20)
  rut: string;
}
