import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { DojoRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { AddInstructorDto } from './team.dto';
import { TeamService } from './team.service';

@Controller('dojos/:dojoId/team')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @Get()
  @DojoRoles(DojoRole.PROFESSOR)
  list(@Param('dojoId') dojoId: string) {
    return this.team.list(dojoId);
  }

  @Post()
  @DojoRoles(DojoRole.PROFESSOR)
  @Throttle({ default: { limit: 20, ttl: 60 * 60 * 1000 } })
  add(
    @Param('dojoId') dojoId: string,
    @Body() dto: AddInstructorDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.team.addInstructor(dojoId, dto, req.user.sub);
  }

  @Post(':userId/invite')
  @DojoRoles(DojoRole.PROFESSOR)
  @Throttle({ default: { limit: 10, ttl: 60 * 60 * 1000 } })
  resend(@Param('dojoId') dojoId: string, @Param('userId') userId: string) {
    return this.team.resendInvite(dojoId, userId);
  }

  @Delete(':userId')
  @DojoRoles(DojoRole.PROFESSOR)
  remove(
    @Param('dojoId') dojoId: string,
    @Param('userId') userId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.team.remove(dojoId, userId, req.user.sub);
  }
}
