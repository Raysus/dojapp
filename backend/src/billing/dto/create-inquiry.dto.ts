import {
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateBillingInquiryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  dojoName!: string;

  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  style?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(40)
  planSlug!: string;

  @IsOptional()
  @IsString()
  @MaxLength(800)
  message?: string;
}
