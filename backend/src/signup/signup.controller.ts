import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import { DojoRole } from '@prisma/client'
import { Public } from '../auth/decorators/public.decorator'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator'
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard'
import { SignupDto } from './signup.dto'
import { SignupService } from './signup.service'

@Controller('signup')
export class SignupController {
  constructor(private readonly signup: SignupService) {}

  @Public()
  @Get('styles')
  styles() {
    return this.signup.styles()
  }

  @Public()
  @Post()
  @Throttle({ default: { limit: 5, ttl: 60 * 60 * 1000 } })
  create(@Body() dto: SignupDto) {
    return this.signup.signup(dto)
  }
}

@Controller('dojos/:dojoId/setup')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class DojoSetupController {
  constructor(private readonly signup: SignupService) {}

  @Get()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  status(@Param('dojoId') dojoId: string) {
    return this.signup.setup(dojoId)
  }
}
