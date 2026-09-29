import { IsBoolean, IsIn, IsOptional, IsString, IsUrl, MaxLength, MinLength, ValidateIf } from 'class-validator'

export class UpdatePushPreferencesDto {
  @IsBoolean()
  classOn!: boolean

  @IsBoolean()
  examOn!: boolean

  @IsBoolean()
  feeOn!: boolean
}

export class SubscribePushDto {
  @IsOptional()
  @IsIn(['web', 'fcm'])
  kind?: 'web' | 'fcm'

  @IsString()
  @MinLength(10)
  @MaxLength(4096)
  @ValidateIf(dto => (dto.kind ?? 'web') !== 'fcm')
  @IsUrl({ protocols: ['https'], require_tld: true })
  endpoint!: string

  @ValidateIf(dto => (dto.kind ?? 'web') !== 'fcm')
  @IsString()
  @MinLength(1)
  @MaxLength(400)
  p256dh?: string

  @ValidateIf(dto => (dto.kind ?? 'web') !== 'fcm')
  @IsString()
  @MinLength(1)
  @MaxLength(400)
  auth?: string
}
