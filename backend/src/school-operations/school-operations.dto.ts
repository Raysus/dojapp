import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
export class ClassExceptionDto {
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) date!: string;
  @IsOptional() @IsUUID() slotId?: string;
  @IsIn(['CANCELLED', 'CHANGED']) status!: 'CANCELLED' | 'CHANGED';
  @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) startTime?: string;
  @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) endTime?: string;
  @IsOptional() @IsString() @MaxLength(120) replacementName?: string;
  @IsString() @MinLength(3) @MaxLength(280) note!: string;
}
export class PublishAnnouncementDto {
  @IsString() @MinLength(3) @MaxLength(120) title!: string;
  @IsString() @MinLength(5) @MaxLength(3000) body!: string;
}
