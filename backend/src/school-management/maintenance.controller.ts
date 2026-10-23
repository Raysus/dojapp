import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { DojoRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { MaintenanceService } from './maintenance.service';
import {
  MaintenanceCreateDto,
  MaintenanceUpdateDto,
  MaintenanceListDto,
  MaintenanceHistoryDto,
} from './maintenance.dto';

@Controller('dojos/:dojoId/management/maintenance')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class MaintenanceController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  board(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
    @Query() query: MaintenanceListDto,
  ) {
    return this.maintenance.board(dojoId, req.user.sub, query);
  }

  @Get(':id/history')
  @Header('Cache-Control', 'no-store')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  history(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Query() query: MaintenanceHistoryDto,
  ) {
    return this.maintenance.history(dojoId, req.user.sub, id, query.cursor);
  }

  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  @Post()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  create(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: MaintenanceCreateDto,
  ) {
    return this.maintenance.create(dojoId, req.user.sub, body);
  }

  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  @Put(':id')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  update(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: MaintenanceUpdateDto,
  ) {
    return this.maintenance.update(dojoId, req.user.sub, id, body);
  }
}
