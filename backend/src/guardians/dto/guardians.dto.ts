import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CONSENT_KINDS } from '../../consents/consents.catalog';
import { ConsentDecisionDto } from '../../consents/dto/consent.dto';

export class AddGuardianDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsEmail()
  @MaxLength(200)
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  relation?: string;

  @IsOptional()
  @IsString()
  @MinLength(6)
  @MaxLength(100)
  password?: string;
}

export class GuardianConsentsDto {
  @IsString()
  @MaxLength(64)
  dojoId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(CONSENT_KINDS.length)
  @ValidateNested({ each: true })
  @Type(() => ConsentDecisionDto)
  decisions!: ConsentDecisionDto[];
}
