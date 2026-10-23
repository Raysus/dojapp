import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { DojoRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { SchoolOperationsService } from './school-operations.service';
import {
  ClassExceptionDto,
  PublishAnnouncementDto,
} from './school-operations.dto';
@Controller('dojos/:dojoId/operations')
@UseGuards(JwtAuthGuard)
export class SchoolOperationsController {
  constructor(private readonly operations: SchoolOperationsService) {}
  @Get('calendar')
  @Header('Cache-Control', 'no-store')
  calendar(@Param('dojoId') d: string, @Req() r: AuthenticatedRequest) {
    return this.operations.calendar(d, r.user.sub);
  }
  @Post('calendar')
  @UseGuards(DojoRoleGuard)
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  save(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Body() dto: ClassExceptionDto,
  ) {
    return this.operations.saveException(d, r.user.sub, dto);
  }
  @Post('calendar/:id/withdraw')
  @UseGuards(DojoRoleGuard)
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  withdraw(
    @Param('dojoId') d: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.operations.withdrawException(d, r.user.sub, id);
  }
  @Get('announcements')
  @Header('Cache-Control', 'no-store')
  announcements(@Param('dojoId') d: string, @Req() r: AuthenticatedRequest) {
    return this.operations.announcements(d, r.user.sub);
  }
  @Post('announcements')
  @UseGuards(DojoRoleGuard)
  @DojoRoles(DojoRole.PROFESSOR)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  publish(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Body() dto: PublishAnnouncementDto,
  ) {
    return this.operations.publish(d, r.user.sub, dto);
  }
  @Post('announcements/:id/read')
  @HttpCode(200)
  confirm(
    @Param('dojoId') d: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.operations.confirm(d, r.user.sub, id);
  }
  @Get('announcements/:id/receipts')
  @Header('Cache-Control', 'no-store')
  @UseGuards(DojoRoleGuard)
  @DojoRoles(DojoRole.PROFESSOR)
  receipts(
    @Param('dojoId') d: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.operations.receipts(d, r.user.sub, id);
  }
  @Post('announcements/:id/withdraw')
  @UseGuards(DojoRoleGuard)
  @DojoRoles(DojoRole.PROFESSOR)
  withdrawAnnouncement(
    @Param('dojoId') d: string,
    @Param('id') id: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.operations.withdrawAnnouncement(d, r.user.sub, id);
  }
}
