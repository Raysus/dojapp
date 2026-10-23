import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class GradeRuleItemDto {
  @IsString()
  gradeId!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(240)
  minMonths?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2000)
  minClasses?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(99)
  minAge?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10)
  stripes?: number;
}

export class SaveGradeRulesDto {
  @IsArray()
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => GradeRuleItemDto)
  items!: GradeRuleItemDto[];
}

export class ChangeStripesDto {
  @IsIn([1, -1])
  delta!: 1 | -1;
}
