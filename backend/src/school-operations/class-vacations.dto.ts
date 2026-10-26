import {
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateClassVacationDto {
  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  startDate!: string;

  @Matches(/^20\d{2}-\d{2}-\d{2}$/)
  endDate!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(280)
  note!: string;
}

export class UpdateClassVacationDto extends CreateClassVacationDto {
  @IsUUID()
  expectedVersion!: string;
}

export class WithdrawClassVacationDto {
  @IsUUID()
  expectedVersion!: string;
}
