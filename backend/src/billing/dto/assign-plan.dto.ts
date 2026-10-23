import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class AssignPlanDto {
  @IsString()
  @MinLength(4)
  planId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(280)
  notes?: string;
}
