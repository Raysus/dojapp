import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
export class PickupDto {
  @IsString() @MinLength(3) @MaxLength(120) name!: string;
  @IsString() @MinLength(2) @MaxLength(80) relationship!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) validUntil!: string;
}
export class GoalDto {
  @IsString() @MinLength(3) @MaxLength(120) title!: string;
  @IsString() @MinLength(5) @MaxLength(1000) description!: string;
  @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) dueDate?: string;
}
export class GoalReviewDto {
  @IsIn(['ACTIVE', 'ACHIEVED', 'PAUSED']) status!: string;
  @IsString() @MinLength(3) @MaxLength(1000) note!: string;
  @IsString() @MaxLength(40) expectedUpdatedAt!: string;
}
export class ReadinessDto {
  @IsString() @MaxLength(40) gradeSince!: string;
  @IsString() @MaxLength(50) gradeId!: string;
  @IsArray()
  @ArrayMaxSize(4)
  @ArrayUnique()
  @IsIn(['BASICS', 'FORMS', 'APPLICATION', 'CONDUCT'], { each: true })
  checks!: string[];
  @IsString() @MaxLength(1000) note!: string;
  @IsOptional() @IsString() @MaxLength(40) expectedUpdatedAt?: string;
}

export class VoidCollectionDto {
  @IsString() @MinLength(5) @MaxLength(280) reason!: string;
}
