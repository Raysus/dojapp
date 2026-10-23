import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class UpdateStudentProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value != null && value !== '')
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  birthDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  emergencyName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  emergencyPhone?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  medicalNotes?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  privateNotes?: string | null;
}
