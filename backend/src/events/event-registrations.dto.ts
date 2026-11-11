import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';

export class EventRegistrationSettingsDto {
  @IsInt()
  @Min(1)
  @Max(500)
  capacity!: number;

  @IsBoolean()
  open!: boolean;
}

export class EventRegistrationDto {
  @IsString()
  @Length(1, 100)
  studentId!: string;
}

export class EventAttendanceDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @ArrayUnique()
  @IsString({ each: true })
  @Length(1, 100, { each: true })
  registrationIds!: string[];
}
