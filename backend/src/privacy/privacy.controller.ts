import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import { Roles } from '../authorization/decorators/roles.decorator'
import { Public } from '../auth/decorators/public.decorator'
import { UserRole } from '@prisma/client'
import { CreatePrivacyRequestDto } from './dto/create-privacy-request.dto'
import { PrivacyService } from './privacy.service'

@Controller('privacy')
export class PrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('requests')
  create(@Body() dto: CreatePrivacyRequestDto) {
    return this.privacy.createRequest(dto)
  }

  @Roles(UserRole.ADMIN)
  @Get('requests')
  list() {
    return this.privacy.listRequests()
  }

  @Roles(UserRole.ADMIN)
  @Patch('requests/:id/resolve')
  resolve(@Param('id') id: string) {
    return this.privacy.resolve(id)
  }

  /** Manual retention sweep (also optional on boot via PRIVACY_RETENTION_ON_BOOT=true). */
  @Roles(UserRole.ADMIN)
  @Post('retention/purge')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  purgeRetention() {
    return this.privacy.purgeRetention()
  }
}
