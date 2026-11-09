import {
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class StartCheckoutDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  planSlug!: string;

  @IsEmail()
  @MaxLength(160)
  payerEmail!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  expectedPriceCents?: number;
}
