import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { CONSENT_KINDS, type ConsentKind } from '../consents.catalog';

export class ConsentDecisionDto {
  @IsIn(CONSENT_KINDS as unknown as string[])
  kind!: ConsentKind;

  @IsBoolean()
  granted!: boolean;
}

class ConsentDecisionsBase {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(CONSENT_KINDS.length)
  @ValidateNested({ each: true })
  @Type(() => ConsentDecisionDto)
  decisions!: ConsentDecisionDto[];

  @IsOptional()
  @IsString()
  @MaxLength(120)
  signerName?: string;

  @IsOptional()
  @IsBoolean()
  signerIsGuardian?: boolean;
}

export class SaveMyConsentsDto extends ConsentDecisionsBase {
  @IsString()
  @MaxLength(64)
  dojoId!: string;
}

export class RecordStudentConsentsDto extends ConsentDecisionsBase {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
