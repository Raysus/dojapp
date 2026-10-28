import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class HistoricalRowDto {
  @IsInt() @Min(1) @Max(10000) line!: number;
  @IsOptional() @IsString() @MaxLength(20) rut?: string;
  @IsOptional() @IsString() @MaxLength(254) email?: string;
  @IsOptional() @IsUUID() studentId?: string;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) date!: string;
  @IsOptional() @IsString() @MaxLength(64) slotId?: string;
  @IsOptional() @IsBoolean() present?: boolean;
  @IsOptional() @IsBoolean() late?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(1000000000) amountCents?: number;
  @IsOptional() @IsString() @MaxLength(120) title?: string;
  @IsOptional() @IsString() @MaxLength(120) reference?: string;
  @IsOptional()
  @IsIn(['mensualidad', 'examen', 'inscripcion', 'tienda', 'otro_ingreso'])
  category?: string;
  @IsOptional() @Matches(/^20\d{2}-(0[1-9]|1[0-2])$/) period?: string;
}
export class HistoryPreviewDto {
  @IsIn(['ATTENDANCE', 'PAYMENT']) kind!: 'ATTENDANCE' | 'PAYMENT';
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => HistoricalRowDto)
  rows!: HistoricalRowDto[];
}
export class HistoryConfirmDto extends HistoryPreviewDto {
  @IsString() @MaxLength(512) previewToken!: string;
}
export class BankRowDto {
  @IsInt() @Min(1) @Max(10000) line!: number;
  @Matches(/^20\d{2}-\d{2}-\d{2}$/) date!: string;
  @IsString() @MaxLength(120) reference!: string;
  @IsInt() @Min(1) @Max(1000000000) amountCents!: number;
  @IsOptional() @IsString() @MaxLength(120) description?: string;
}
export class BankPreviewDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => BankRowDto)
  rows!: BankRowDto[];
}
export class BankSelectionDto {
  @IsInt() @Min(1) @Max(10000) line!: number;
  @IsUUID() entryId!: string;
  @IsInt() @Min(1) @Max(1000000000) expectedAmountCents!: number;
  @IsString() @MaxLength(40) expectedUpdatedAt!: string;
}
export class BankConfirmDto extends BankPreviewDto {
  @IsString() @MaxLength(512) previewToken!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => BankSelectionDto)
  selections!: BankSelectionDto[];
}

export class BankAmountAllocationDto extends BankSelectionDto {
  @IsInt() @Min(1) @Max(1000000000) amountCents!: number;
}
export class BankAllocateDto extends BankPreviewDto {
  @IsString() @MaxLength(512) previewToken!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => BankAmountAllocationDto)
  selections!: BankAmountAllocationDto[];
}
