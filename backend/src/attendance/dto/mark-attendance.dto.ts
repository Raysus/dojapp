import { IsBoolean, IsOptional, IsUUID, IsDateString, IsString, MaxLength } from 'class-validator'

export class MarkAttendanceDto {
    @IsUUID()
    userId: string

    @IsBoolean()
    present: boolean

    @IsOptional()
    @IsBoolean()
    late?: boolean

    @IsOptional()
    @IsString()
    @MaxLength(280)
    note?: string

    @IsOptional()
    @IsDateString()
    date?: string

    @IsOptional()
    @IsString()
    @MaxLength(64)
    slotId?: string
}
