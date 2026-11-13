import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import type { ClassIncidentCategory } from '@prisma/client';

const day = /^20\d{2}-\d{2}-\d{2}$/;

export class PassBatchDto {
  @IsIn(['ISSUE', 'REVOKE'])
  action!: 'ISSUE' | 'REVOKE';

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  ids!: string[];

  @ValidateIf(
    (dto: PassBatchDto) => dto.action === 'ISSUE' || dto.sessions !== undefined,
  )
  @IsIn([4, 8])
  sessions?: number;

  @ValidateIf(
    (dto: PassBatchDto) => dto.action === 'ISSUE' || dto.startsOn !== undefined,
  )
  @Matches(day)
  startsOn?: string;

  @ValidateIf(
    (dto: PassBatchDto) => dto.action === 'ISSUE' || dto.endsOn !== undefined,
  )
  @Matches(day)
  endsOn?: string;
}

export class ConfirmPassBatchDto extends PassBatchDto {
  @IsUUID('4')
  requestId!: string;

  @Matches(/^[a-f0-9]{64}$/)
  preview!: string;
}

export class ToggleReportScheduleDto {
  @IsBoolean()
  enabled!: boolean;
}

export class CreateClassIncidentDto {
  @IsUUID('4')
  requestId!: string;

  @Matches(day)
  occurredOn!: string;

  @IsOptional()
  @IsUUID('4')
  slotId?: string;

  @IsIn(['SAFETY', 'CONDUCT', 'FACILITIES', 'OTHER'])
  category!: ClassIncidentCategory;

  @IsString()
  @MaxLength(800)
  facts!: string;

  @IsString()
  @MaxLength(600)
  actionTaken!: string;
}

export class ReviewClassIncidentDto {
  @IsInt()
  @Min(1)
  version!: number;

  @IsString()
  @MaxLength(600)
  followUp!: string;

  @IsBoolean()
  close!: boolean;

  @ValidateIf(
    (dto: ReviewClassIncidentDto) =>
      !dto.close || dto.nextReviewOn !== undefined,
  )
  @Matches(day)
  nextReviewOn?: string;
}
