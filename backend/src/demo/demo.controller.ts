import { Body, Controller, HttpCode, Post } from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import { IsIn } from 'class-validator'
import { Public } from '../auth/decorators/public.decorator'
import { DEMO_ROLES, type DemoRole } from './demo.catalog'
import { DemoService } from './demo.service'

class DemoSessionDto {
  @IsIn(DEMO_ROLES)
  role: DemoRole
}

@Controller('demo')
export class DemoController {
  constructor(private readonly demo: DemoService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post('session')
  session(@Body() body: DemoSessionDto) {
    return this.demo.session(body.role)
  }
}
