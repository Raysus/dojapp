import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { CreateClassSlotDto } from '../schedule/dto/schedule.dto';

export class SetupVersionDto {
  @IsInt() @Min(0) version!: number;
}
export class SetupStepDto extends SetupVersionDto {
  @IsInt() @Min(1) @Max(5) step!: number;
}
const blankToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;
export class SetupDetailsDto extends SetupVersionDto {
  @IsOptional() @Transform(blankToNull) @IsString() @MaxLength(160) address?:
    string | null;
  @IsOptional() @Transform(blankToNull) @IsString() @MaxLength(80) city?:
    string | null;
  @IsOptional() @Transform(blankToNull) @IsEmail() @MaxLength(120) email?:
    string | null;
  @IsOptional()
  @Transform(blankToNull)
  @Matches(/^\+?[\d\s()-]{8,20}$/)
  whatsapp?: string | null;
}
export class SetupClassDto extends CreateClassSlotDto {
  @IsInt() @Min(0) version!: number;
}
export class SetupFeesDto extends SetupVersionDto {
  @IsInt() @Min(0) @Max(10000000) amountCents!: number;
  @IsInt() @Min(1) @Max(28) dueDay!: number;
}
export class SetupStudentsDto extends SetupVersionDto {
  @IsIn(['MANUAL', 'IMPORT', 'ENROLLMENT', 'LATER']) approach!:
    'MANUAL' | 'IMPORT' | 'ENROLLMENT' | 'LATER';
}
