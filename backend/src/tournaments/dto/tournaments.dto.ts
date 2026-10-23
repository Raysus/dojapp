import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const GENDERS = ['M', 'F', 'MIXED'] as const;
export const DISCIPLINES = ['KATA', 'KUMITE'] as const;
export const FORMATS = ['SINGLE_ELIMINATION', 'ROUND_ROBIN'] as const;

export class CreateTournamentDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title!: string;

  @Matches(DAY)
  date!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  place?: string;

  @IsOptional()
  @IsBoolean()
  hosted?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class UpdateTournamentDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @Matches(DAY)
  date?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  place?: string | null;

  @IsOptional()
  @IsBoolean()
  hosted?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class CategoryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @IsIn(DISCIPLINES)
  discipline!: (typeof DISCIPLINES)[number];

  @IsOptional()
  @IsIn(FORMATS)
  format?: (typeof FORMATS)[number];

  @IsOptional()
  @IsIn(GENDERS)
  gender?: (typeof GENDERS)[number];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(99)
  minAge?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(99)
  maxAge?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(300)
  minWeight?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(300)
  maxWeight?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  minGradeOrder?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  maxGradeOrder?: number | null;
}

export class GuestDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  clubName?: string;
}

export class AddEntriesDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  userIds?: string[];

  @IsOptional()
  @ValidateNested()
  @Type(() => GuestDto)
  guest?: GuestDto;

  @IsOptional()
  @IsString()
  categoryId?: string;

  @IsOptional()
  @IsIn(['M', 'F'])
  gender?: 'M' | 'F';

  @IsOptional()
  @IsNumber()
  @Min(10)
  @Max(300)
  weightKg?: number;
}

export class UpdateEntryDto {
  @IsOptional()
  @IsString()
  categoryId?: string | null;

  @IsOptional()
  @IsIn(['M', 'F'])
  gender?: 'M' | 'F' | null;

  @IsOptional()
  @IsNumber()
  @Min(10)
  @Max(300)
  weightKg?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3)
  place?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  resultNote?: string | null;
}

export class MatchResultDto {
  @IsOptional() @IsInt() @Min(0) expectedRefereeVersion?: number;

  @IsOptional()
  @IsString()
  winnerEntryId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  akaScore?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  aoScore?: string | null;
}

export class GenerateBracketDto {
  @IsOptional()
  @IsBoolean()
  force?: boolean;
}

export class MatchOperationDto {
  @IsOptional() @IsString() @MaxLength(30) tatami?: string | null;
  @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) scheduledTime?:
    | string
    | null;
  @IsOptional() @IsInt() @Min(1) @Max(120) durationMinutes?: number;
  @IsOptional() @IsIn(['PENDING', 'CALLED', 'IN_PROGRESS']) operationStatus?:
    | 'PENDING'
    | 'CALLED'
    | 'IN_PROGRESS';
}
