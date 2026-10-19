import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
export class DeskActionDto {
  @IsUUID() requestId!: string;
  @IsInt() @Min(0) expectedVersion!: number;
  @IsIn([
    'START',
    'PAUSE',
    'RESET',
    'CONFIG',
    'SCORE',
    'CORRECTION',
    'PENALTY',
    'TIME',
  ])
  action!: string;
  @IsOptional() @IsIn(['AKA', 'AO']) side?: 'AKA' | 'AO';
  @IsOptional() @IsInt() @Min(-1) @Max(3600) value?: number;
  @IsOptional() @IsInt() @Min(10) @Max(3600) durationSeconds?: number;
  @IsOptional() @IsInt() @Min(1) @Max(10) penaltyLimit?: number;
  @IsOptional() @IsString() @MaxLength(60) penaltyLabel?: string;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
}
export class ScreenLinkDto {
  @IsBoolean() enabled!: boolean;
}
