import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const BUDO_KINDS = [
  'SEMINAR',
  'COURSE',
  'CAMP',
  'REFEREE',
  'OTHER',
] as const;
export type BudoKind = (typeof BUDO_KINDS)[number];

export class AddBudoRecordDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsString({ each: true })
  userIds!: string[];

  @IsIn(BUDO_KINDS)
  kind!: BudoKind;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  instructor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  place?: string;

  @IsOptional()
  @IsNumber()
  @Min(0.5)
  @Max(200)
  hours?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class TransferStudentDto {
  @IsString()
  toDojoId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}
