import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  BLOCK_KINDS,
  MAX_BLOCK_MINUTES,
  MAX_BLOCKS,
  type BlockKind,
} from '../lesson-plans.logic';

export class LessonBlockDto {
  @IsIn(BLOCK_KINDS as unknown as string[])
  kind!: BlockKind;

  @IsInt()
  @Min(1)
  @Max(MAX_BLOCK_MINUTES)
  minutes!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class CreateLessonPlanDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  focus?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BLOCKS)
  @ValidateNested({ each: true })
  @Type(() => LessonBlockDto)
  blocks!: LessonBlockDto[];
}

export class UpdateLessonPlanDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  focus?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BLOCKS)
  @ValidateNested({ each: true })
  @Type(() => LessonBlockDto)
  blocks?: LessonBlockDto[];
}

export class SetClassPlanDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  slotId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  planId?: string | null;
}
