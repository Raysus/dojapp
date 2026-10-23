import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateFollowUpDto {
  @IsUUID()
  userId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
