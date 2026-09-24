import { IsArray, IsBoolean, IsDateString, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator'
import { Type } from 'class-transformer'

export class AttendanceRecordDto {
    @IsString()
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
}

export class TakeAttendanceDto {
    @IsDateString()
    date: string

    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => AttendanceRecordDto)
    records: AttendanceRecordDto[]
}