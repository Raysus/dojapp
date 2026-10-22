import {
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
} from 'class-validator';

export class MaintenanceListDto {
  @IsOptional()
  @IsIn(['ACTIVE', 'ALL', 'OPEN', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED'])
  status?: 'ACTIVE' | 'ALL' | 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CANCELLED';

  @IsOptional() @IsUUID() cursor?: string;
}
export class MaintenanceHistoryDto {
  @IsOptional() @IsUUID() cursor?: string;
}
export class MaintenanceCreateDto {
  @IsUUID() itemId!: string;
  @IsString() @MinLength(3) @MaxLength(120) title!: string;
  @IsString() @MinLength(3) @MaxLength(2000) description!: string;
  @IsOptional() @IsUUID() assignedToId?: string | null;
  @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) reviewDate?: string | null;
  @IsInt() @Min(0) @Max(2000000000) costClp!: number;
}
export class MaintenanceUpdateDto {
  @IsString() @MinLength(3) @MaxLength(120) title!: string;
  @IsString() @MinLength(3) @MaxLength(2000) description!: string;
  @IsIn(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED'])
  status!: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CANCELLED';
  @IsOptional() @IsUUID() assignedToId?: string | null;
  @IsOptional() @Matches(/^20\d{2}-\d{2}-\d{2}$/) reviewDate?: string | null;
  @IsInt() @Min(0) @Max(2000000000) costClp!: number;
  @IsString() @MinLength(3) @MaxLength(1000) note!: string;
  @IsString() @MaxLength(40) expectedUpdatedAt!: string;
}
