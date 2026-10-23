import { ContentType } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';

export const CONTENT_SCOPES = ['DOJO', 'ORGANIZATION'] as const;
export type ContentScope = (typeof CONTENT_SCOPES)[number];

export class CreateContentDto {
  @IsString()
  title!: string;

  @IsEnum(ContentType)
  type!: ContentType;

  @IsOptional()
  @IsString()
  url?: string;

  @IsOptional()
  @IsString()
  body?: string;

  // The server sets this based on the Dojo's style.
  @IsOptional()
  @IsUUID()
  styleId?: string;

  @IsOptional()
  @IsUUID()
  gradeId?: string;

  /** DOJO by default; ORGANIZATION only for that organization's representatives. */
  @IsOptional()
  @IsIn(CONTENT_SCOPES)
  scope?: ContentScope;

  @IsOptional()
  @IsBoolean()
  staffOnly?: boolean;
}
