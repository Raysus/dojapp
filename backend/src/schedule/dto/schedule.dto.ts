import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export class CreateClassSlotDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  capacity?: number | null;
  @IsInt()
  @Min(1)
  @Max(7)
  weekday!: number;

  @Matches(TIME)
  startTime!: string;

  @IsOptional()
  @ValidateIf((_, value) => value != null && value !== '')
  @Matches(TIME)
  endTime?: string | null;

  @IsString()
  @MaxLength(80)
  name!: string;
}

export class UpdateClassSlotDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  capacity?: number | null;
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(7)
  weekday?: number;

  @IsOptional()
  @Matches(TIME)
  startTime?: string;

  @IsOptional()
  @ValidateIf((_, value) => value != null && value !== '')
  @Matches(TIME)
  endTime?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  studentIds?: string[];
}
