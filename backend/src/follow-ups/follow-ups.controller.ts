import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { CreateFollowUpDto } from './dto/follow-up.dto';
import { FollowUpsService } from './follow-ups.service';

@Controller('dojos/:dojoId/follow-ups')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
@DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
export class FollowUpsController {
  constructor(private readonly followUps: FollowUpsService) {}

  @Get()
  list(@Param('dojoId') dojoId: string, @Req() req: AuthenticatedRequest) {
    return this.followUps.list(dojoId, req.user.sub);
  }

  @Get('attendance-alerts')
  alerts(@Param('dojoId') dojoId: string, @Req() req: AuthenticatedRequest) {
    return this.followUps.attendanceAlerts(dojoId, req.user.sub);
  }

  @Post()
  record(
    @Param('dojoId') dojoId: string,
    @Body() dto: CreateFollowUpDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.followUps.record(dojoId, req.user.sub, dto);
  }
}
