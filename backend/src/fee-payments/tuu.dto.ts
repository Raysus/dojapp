import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsUUID,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class TuuAccountDto {
  @IsString()
  @Matches(/^[a-zA-Z0-9_-]{1,100}$/)
  accountId!: string;

  @IsOptional()
  @IsString()
  @MinLength(16)
  @MaxLength(512)
  secret?: string;

  @IsIn(['sandbox', 'production'])
  environment!: 'sandbox' | 'production';

  @IsBoolean()
  enabled!: boolean;
}

export class FeeCheckoutDto {
  @IsOptional()
  @IsIn(['MERCADOPAGO', 'TUU'])
  provider?: 'MERCADOPAGO' | 'TUU';

  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9]{8,15}$/)
  phone?: string;
}

export class FamilyCheckoutDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  entryIds!: string[];
}
