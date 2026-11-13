import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  ConversionQuery,
  CreateClassPassDto,
  TrialAttendanceDto,
} from './school-day.dto';
import { SchoolDayService } from './school-day.service';
import {
  CreateRenewalSeasonDto,
  RespondToRenewalDto,
} from './enrollment-renewals.dto';
import { EnrollmentRenewalsService } from './enrollment-renewals.service';

@Controller('dojos/:dojoId')
export class SchoolDayController {
  constructor(
    private readonly service: SchoolDayService,
    private readonly renewals: EnrollmentRenewalsService,
  ) {}

  @Get('renewal-seasons')
  @Header('Cache-Control', 'private, no-store')
  listSeasons(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.renewals.list(dojoId, req.user.sub);
  }

  @Post('renewal-seasons')
  createSeason(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateRenewalSeasonDto,
  ) {
    return this.renewals.create(dojoId, req.user.sub, dto);
  }

  @Get('renewal-seasons/:seasonId')
  @Header('Cache-Control', 'private, no-store')
  season(
    @Param('dojoId') dojoId: string,
    @Param('seasonId') seasonId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.renewals.detail(dojoId, seasonId, req.user.sub);
  }

  @Patch('renewal-seasons/:seasonId/close')
  closeSeason(
    @Param('dojoId') dojoId: string,
    @Param('seasonId') seasonId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.renewals.close(dojoId, seasonId, req.user.sub);
  }

  @Get('students/:studentId/renewal')
  @Header('Cache-Control', 'private, no-store')
  currentRenewal(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.renewals.current(dojoId, studentId, req.user.sub);
  }

  @Patch('students/:studentId/renewal/:seasonId')
  respondToRenewal(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Param('seasonId') seasonId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: RespondToRenewalDto,
  ) {
    return this.renewals.respond(
      dojoId,
      studentId,
      seasonId,
      req.user.sub,
      dto,
    );
  }

  @Get('enrollment-conversion')
  @Header('Cache-Control', 'private, no-store')
  conversion(
    @Param('dojoId') dojoId: string,
    @Query() query: ConversionQuery,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.conversion(dojoId, req.user.sub, query);
  }

  @Patch('enrollment-conversion/:id/trial')
  trial(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Body() dto: TrialAttendanceDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.markTrial(dojoId, id, req.user.sub, dto);
  }

  @Get('school-day')
  @Header('Cache-Control', 'private, no-store')
  day(
    @Param('dojoId') dojoId: string,
    @Query('date') date: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.day(dojoId, req.user.sub, date);
  }

  @Get('class-passes')
  @Header('Cache-Control', 'private, no-store')
  passes(
    @Param('dojoId') dojoId: string,
    @Query('studentId') studentId: string | undefined,
    @Query('staff') staff: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.listPasses(
      dojoId,
      req.user.sub,
      studentId,
      staff === '1',
    );
  }

  @Post('class-passes')
  issue(
    @Param('dojoId') dojoId: string,
    @Body() dto: CreateClassPassDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.issuePass(dojoId, req.user.sub, dto);
  }

  @Patch('class-passes/:id/revoke')
  revoke(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.revokePass(dojoId, id, req.user.sub);
  }
}
