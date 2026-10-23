import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { TournamentDeskService } from './tournament-desk.service';
import { DeskActionDto, ScreenLinkDto } from './tournament-desk.dto';
@Controller('dojos/:dojoId/tournaments/:id')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class TournamentDeskController {
  constructor(private readonly desk: TournamentDeskService) {}
  @Post('matches/:matchId/desk')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  action(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Param('matchId') matchId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: DeskActionDto,
  ) {
    return this.desk.action(dojoId, id, matchId, req.user.sub, dto);
  }
  @Get('matches/:matchId/desk')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  history(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Param('matchId') matchId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.desk.history(dojoId, id, matchId, req.user.sub);
  }
  @Post('screen')
  @DojoRoles(DojoRole.PROFESSOR)
  screen(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: ScreenLinkDto,
  ) {
    return this.desk.screenLink(dojoId, id, req.user.sub, dto.enabled);
  }
}
@Controller('public/tournament-screen')
export class TournamentScreenController {
  constructor(private readonly desk: TournamentDeskService) {}
  @Public()
  @Get(':token')
  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  @Throttle({ default: { limit: 90, ttl: 60000 } })
  screen(@Param('token') token: string) {
    return this.desk.publicScreen(token);
  }
}
