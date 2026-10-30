import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class NotifyOikkaAffiliationDto {
  @IsUUID()
  requestId!: string;

  @IsIn(['CARLOS', 'CHASE'])
  recipient!: 'CARLOS' | 'CHASE';

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  instructorName!: string;

  @Transform(trim)
  @IsEmail()
  @MaxLength(200)
  email!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(30)
  phone?: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(140)
  schoolName!: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  city!: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  region!: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  martialArt!: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  style!: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  rank!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  teachingExperience?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(160)
  currentOrganization?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(240)
  publicLink?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1200)
  motivation?: string;
}
