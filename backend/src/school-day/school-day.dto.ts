import { IsIn, IsString, IsUUID, Length, Matches } from 'class-validator';

const calendarDate = /^20\d{2}-\d{2}-\d{2}$/;

export class ConversionQuery {
  @Matches(calendarDate)
  from!: string;

  @Matches(calendarDate)
  until!: string;
}

export class TrialAttendanceDto {
  @IsIn(['ATTENDED', 'MISSED', 'PENDING'])
  status!: 'ATTENDED' | 'MISSED' | 'PENDING';

  @Matches(calendarDate)
  day!: string;
}

export class CreateClassPassDto {
  @IsUUID('4')
  requestId!: string;

  @IsString()
  @Length(1, 100)
  studentId!: string;

  @IsIn([4, 8])
  sessions!: number;

  @Matches(calendarDate)
  startsOn!: string;

  @Matches(calendarDate)
  endsOn!: string;
}
