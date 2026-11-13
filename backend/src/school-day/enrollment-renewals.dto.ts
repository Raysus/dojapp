import { IsBoolean, IsIn, IsString, Matches, MaxLength } from 'class-validator';
import type { EnrollmentRenewalDecision } from '@prisma/client';

const dateFormat = /^20\d{2}-\d{2}-\d{2}$/;

export class CreateRenewalSeasonDto {
  @IsString()
  @MaxLength(100)
  title!: string;

  @Matches(dateFormat)
  startsOn!: string;

  @Matches(dateFormat)
  endsOn!: string;
}

export class RespondToRenewalDto {
  @IsIn(['CONTINUE', 'DECLINE'])
  decision!: EnrollmentRenewalDecision;

  @IsBoolean()
  reviewedDetails!: boolean;
}
