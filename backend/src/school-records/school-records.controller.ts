import type { AuthenticatedRequest } from '../auth/authenticated-request';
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
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SchoolReportsService } from './school-reports.service';
import { StudentContinuityService } from './student-continuity.service';
import { StudentContinuityDto, WithdrawPauseDto } from './school-records.dto';
@Controller('dojos/:dojoId/records')
@UseGuards(JwtAuthGuard)
export class SchoolRecordsController {
  constructor(
    private readonly reports: SchoolReportsService,
    private readonly continuity: StudentContinuityService,
  ) {}
  @Get('report') @Header('Cache-Control', 'no-store') report(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
    @Req() req: AuthenticatedRequest,
    @Query('from') from: string,
    @Query('until') until: string,
    @Query('slotId') slotId?: string,
    @Query('studentId') studentId?: string,
  ) {
    return this.reports.report(
      dojoId,
      req.user.sub,
      from,
      until,
      slotId,
      studentId,
    );
  }
  @Get('students/:studentId/continuity')
  @Header('Cache-Control', 'no-store')
  view(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.continuity.view(dojoId, req.user.sub, studentId);
  }
  @Post('students/:studentId/continuity') append(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: StudentContinuityDto,
  ) {
    return this.continuity.append(dojoId, req.user.sub, studentId, body);
  }
  @Post('students/:studentId/continuity/events/:eventId/withdraw') withdraw(
    @Param('dojoId', ParseUUIDPipe) dojoId: string,
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: WithdrawPauseDto,
  ) {
    return this.continuity.withdrawPause(
      dojoId,
      req.user.sub,
      studentId,
      eventId,
      body,
    );
  }
}
