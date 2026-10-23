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
  MinLength,
  ValidateNested,
} from 'class-validator';
export class AllocationDto {
  @IsUUID() entryId!: string;
  @IsInt() @Min(1) @Max(10000000) amountCents!: number;
  @IsInt() @Min(1) expectedAmountCents!: number;
}
export class FamilyPaymentDto {
  @IsUUID() requestId!: string;
  @IsIn(['PAYMENT', 'DISCOUNT']) kind!: 'PAYMENT' | 'DISCOUNT';
  @IsOptional() @IsIn(['CASH', 'TRANSFER']) method?: 'CASH' | 'TRANSFER';
  @IsString() @MinLength(2) @MaxLength(200) reason!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AllocationDto)
  items!: AllocationDto[];
}
export class FamilyAgreementDto {
  @IsOptional() @IsUUID() agreementId?: string | null;
}
export class FamilyReportDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) period!: string;
  @IsString() @MaxLength(2000) summary!: string;
  @IsString() @MaxLength(1000) goals!: string;
  @IsBoolean() publish!: boolean;
  @IsOptional() @IsString() expectedUpdatedAt?: string;
}
