import { IsInt, Max, Min } from 'class-validator';

export class UpdatePlanPriceDto {
  @IsInt()
  @Min(1)
  @Max(10000000)
  priceCents!: number;
}

export class UpdateMarketplaceFeeDto {
  @IsInt()
  @Min(0)
  @Max(1999)
  feeBasisPoints!: number;
}
