import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  Equals,
  IsArray,
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const IMPORT_BATCH_MAX = 50;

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

export class ImportStudentRowDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @IsEmail()
  @MaxLength(200)
  email: string;

  @IsString()
  @MaxLength(20)
  rut: string;

  @IsUUID()
  gradeId: string;
}

export class ImportStudentsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(IMPORT_BATCH_MAX)
  @ValidateNested({ each: true })
  @Type(() => ImportStudentRowDto)
  rows: ImportStudentRowDto[];

  @IsBoolean()
  sendInvites: boolean;

  @Equals(true, { message: 'Confirma que tienes la autorización de los alumnos o sus tutores.' })
  tutorOk: boolean;
}

export class SetStudentRutDto {
  @IsString()
  @MaxLength(20)
  rut: string;
}
