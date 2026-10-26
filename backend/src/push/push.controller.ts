import {
  Body,
  Controller,
  Delete,
  Get,
  Put,
  Req,
  Query,
  Header,
} from '@nestjs/common';
import { SubscribePushDto, UpdatePushPreferencesDto } from './dto/push.dto';
import { PushService } from './push.service';

@Controller('push')
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get('diagnostics')
  @Header('Cache-Control', 'no-store')
  diagnostics(
    @Req() req: { user: { sub: string } },
    @Query('scope') scope = 'mine',
    @Query('cursor') cursor?: string,
  ) {
    return this.push.diagnostics(req.user.sub, scope, cursor);
  }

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
