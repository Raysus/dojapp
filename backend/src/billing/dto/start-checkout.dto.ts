import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class StartCheckoutDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  planSlug!: string;

  @IsEmail()
  @MaxLength(160)
  payerEmail!: string;
}
