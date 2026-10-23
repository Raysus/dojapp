import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  IsUUID,
} from 'class-validator';

export class CreateLedgerDto {
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsIn(['INCOME', 'EXPENSE'])
  kind!: 'INCOME' | 'EXPENSE';

  @IsString()
  @MaxLength(40)
  category!: string;

  @IsString()
  @MaxLength(120)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  amountCents!: number;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  occurredOn?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dueOn?: string;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  paid?: boolean;
}

export class UpdateLedgerDto {
  @IsOptional()
  @IsIn(['PENDING', 'PAID', 'CANCELLED'])
  status?: 'PENDING' | 'PAID' | 'CANCELLED';

  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  amountCents?: number;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  occurredOn?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dueOn?: string;
}

export class ListLedgerQueryDto {
  @IsOptional()
  @IsIn(['dojo', 'organization'])
  scope?: 'dojo' | 'organization';

  @IsOptional()
  @Matches(/^\d{4}-\d{2}$/)
  month?: string;

  @IsOptional()
  @IsIn(['INCOME', 'EXPENSE'])
  kind?: 'INCOME' | 'EXPENSE';
}
