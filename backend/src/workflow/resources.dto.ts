import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
export class SpaceDto {
  @IsOptional() @IsUUID() expectedVersion?: string | null;
  @IsString() @MaxLength(80) name!: string;
  @IsOptional() @IsInt() @Min(1) @Max(10000) capacity?: number | null;
}
export class ResourcePlanDto {
  @IsUUID() requestId!: string;
  @IsOptional() @IsUUID() expectedVersion?: string | null;
  @IsOptional() @IsUUID() slotId?: string | null;
  @IsOptional() @IsUUID() eventId?: string | null;
  @IsString() @MaxLength(120) title!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) startDate!: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) endDate!: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) startTime!: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) endTime!: string;
  @IsOptional() @IsUUID() instructorId?: string | null;
  @IsOptional() @IsUUID() spaceId?: string | null;
  @IsBoolean() replacement!: boolean;
  @IsString() @MaxLength(280) note!: string;
}
export class ResourceVersionDto {
  @IsUUID() expectedVersion!: string;
}
