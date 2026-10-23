import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  Max,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { Type } from 'class-transformer';
import { DojoRole, UserRole } from '@prisma/client';

export class RegistryUsersQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 20;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;
}

export class CreateAdminUserDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(6)
  password!: string;

  @IsString()
  @MinLength(1)
  name!: string;

  @IsEnum(UserRole)
  role!: UserRole;

  @IsOptional()
  @IsUUID()
  dojoId?: string;

  @IsOptional()
  @IsEnum(DojoRole)
  dojoRole?: DojoRole;

  @IsOptional()
  @IsUUID()
  gradeId?: string;
}

export class AssignUserToDojoDto {
  @IsUUID()
  dojoId!: string;

  @IsEnum(DojoRole)
  dojoRole!: DojoRole;

  @ValidateIf((o: AssignUserToDojoDto) => o.dojoRole === DojoRole.STUDENT)
  @IsUUID()
  gradeId?: string;
}

export class CreateAdminContentDto {
  @IsString()
  @MinLength(1)
  title!: string;

  @IsEnum(['PDF', 'VIDEO', 'TEXT', 'LINK'] as const)
  type!: 'PDF' | 'VIDEO' | 'TEXT' | 'LINK';

  @ValidateIf((o: CreateAdminContentDto) => o.type !== 'TEXT')
  @IsString()
  @MinLength(1)
  url?: string;

  @IsOptional()
  @IsString()
  body?: string;

  @IsOptional()
  @IsUUID()
  gradeId?: string;

  @IsOptional()
  @IsBoolean()
  staffOnly?: boolean;
}

export class CreateStyleDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class CreateDojoDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsUUID()
  styleId!: string;
}

export class CreateGradeDto {
  @IsUUID()
  styleId!: string;

  @IsString()
  @MinLength(1)
  name!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  order!: number;
}

export class UpdateAdminUserDto {
  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsString()
  @MinLength(6)
  password?: string;
}

export class UpdateStyleDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class UpdateDojoDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsUUID()
  styleId?: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== '')
  @IsUUID()
  organizationId?: string | null;
}

export class UpdateGradeDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  order?: number;
}

export class CreateOrganizationDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  slug?: string;

  @IsOptional()
  @IsString()
  fullName?: string;
}

export class OrganizationRepresentativeDto {
  @IsUUID()
  userId!: string;
}

export class UpdateOrganizationDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  slug?: string;

  @IsOptional()
  @IsString()
  fullName?: string;
}
