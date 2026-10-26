import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
export class SessionSelectionDto {
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @IsUUID() slotId!: string;
}
export class ConfirmClassDto extends SessionSelectionDto {
  @IsUUID() studentId!: string;
  @IsBoolean() attending!: boolean;
  @IsOptional() @IsInt() @Min(0) expectedVersion?: number | null;
}
export class QrCheckinDto {
  @IsUUID() studentId!: string;
  @IsString() @MinLength(40) @MaxLength(80) token!: string;
}
