import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class SaveClassClosureDto {
  @IsDateString() date!: string;
  @IsOptional() @IsString() @MaxLength(100) slotId?: string;
  @IsString() @MaxLength(3000) worked!: string;
  @IsString() @MaxLength(1500) nextClass!: string;
  @IsString() @MaxLength(1000) notes!: string;
  @IsUUID() requestId!: string;
  @IsOptional() @IsInt() @Min(1) expectedVersion?: number | null;
}
