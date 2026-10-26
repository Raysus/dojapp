import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ClassParticipationService } from './class-participation.service';
import {
  ConfirmClassDto,
  QrCheckinDto,
  SessionSelectionDto,
} from './dto/class-participation.dto';

@Controller('class-participation')
@UseGuards(JwtAuthGuard)
export class ClassParticipationController {
  constructor(private readonly service: ClassParticipationService) {}
  @Get('dojos/:dojoId/students/:studentId')
  @Header('Cache-Control', 'no-store')
  upcoming(
    @Param('dojoId', ParseUUIDPipe) dojo: string,
    @Param('studentId', ParseUUIDPipe) student: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.upcoming(dojo, student, req.user.sub);
  }
  @Post('dojos/:dojoId/confirmations')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  confirm(
    @Param('dojoId', ParseUUIDPipe) dojo: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: ConfirmClassDto,
  ) {
    return this.service.confirm(dojo, req.user.sub, body);
  }
  @Post('dojos/:dojoId/qr')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  qr(
    @Param('dojoId', ParseUUIDPipe) dojo: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: SessionSelectionDto,
  ) {
    return this.service.createQr(dojo, req.user.sub, body);
  }
  @Post('checkins')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  checkin(@Req() req: AuthenticatedRequest, @Body() body: QrCheckinDto) {
    return this.service.checkin(req.user.sub, body);
  }
  @Get('dojos/:dojoId/session')
  @Header('Cache-Control', 'no-store')
  session(
    @Param('dojoId', ParseUUIDPipe) dojo: string,
    @Req() req: AuthenticatedRequest,
    @Query() selection: SessionSelectionDto,
  ) {
    return this.service.staffSession(dojo, req.user.sub, selection);
  }
}
