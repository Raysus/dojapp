import { Body, Controller, Delete, Get, Put, Req } from '@nestjs/common';
import { SubscribePushDto, UpdatePushPreferencesDto } from './dto/push.dto';
import { PushService } from './push.service';

@Controller('push')
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get('me')
  me(@Req() req: { user: { sub: string } }) {
    return this.push.stateFor(req.user.sub);
  }

  @Put('me')
  save(
    @Req() req: { user: { sub: string } },
    @Body() dto: UpdatePushPreferencesDto,
  ) {
    return this.push.savePreferences(req.user.sub, dto);
  }

  @Put('devices')
  subscribe(
    @Req() req: { user: { sub: string } },
    @Body() dto: SubscribePushDto,
  ) {
    return this.push.subscribe(req.user.sub, dto);
  }

  @Delete('devices')
  clear(@Req() req: { user: { sub: string } }) {
    return this.push.clearDevices(req.user.sub);
  }
}
