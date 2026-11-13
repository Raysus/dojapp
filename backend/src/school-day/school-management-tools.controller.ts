import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Header,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { SchoolReportCadence } from '@prisma/client';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { ClassIncidentsService } from './class-incidents.service';
import { PassBatchesService } from './pass-batches.service';
import { ScheduledSchoolReportsService } from './scheduled-school-reports.service';
import {
  ConfirmPassBatchDto,
  CreateClassIncidentDto,
  PassBatchDto,
  ReviewClassIncidentDto,
  ToggleReportScheduleDto,
} from './school-management-tools.dto';

@Controller('dojos/:dojoId')
export class SchoolManagementToolsController {
  constructor(
    private readonly passes: PassBatchesService,
    private readonly reports: ScheduledSchoolReportsService,
    private readonly incidents: ClassIncidentsService,
  ) {}

  @Post('class-pass-batches/preview')
  @Header('Cache-Control', 'private, no-store')
  preview(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: PassBatchDto,
  ) {
    return this.passes.preview(dojoId, req.user.sub, dto);
  }

  @Post('class-pass-batches')
  apply(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: ConfirmPassBatchDto,
  ) {
    return this.passes.apply(dojoId, req.user.sub, dto);
  }

  @Get('scheduled-reports')
  @Header('Cache-Control', 'private, no-store')
  listReports(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.reports.list(dojoId, req.user.sub);
  }

  @Put('scheduled-reports/:cadence')
  toggleReport(
    @Param('dojoId') dojoId: string,
    @Param('cadence', new ParseEnumPipe(SchoolReportCadence))
    cadence: SchoolReportCadence,
    @Req() req: AuthenticatedRequest,
    @Body() dto: ToggleReportScheduleDto,
  ) {
    return this.reports.toggle(dojoId, req.user.sub, cadence, dto.enabled);
  }

  @Get('class-incidents')
  @Header('Cache-Control', 'private, no-store')
  listIncidents(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
    @Query('closed') closed: string | undefined,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
  ) {
    return this.incidents.list(
      dojoId,
      req.user.sub,
      closed === '1',
      Math.max(1, Math.min(1000, page)),
    );
  }

  @Post('class-incidents')
  createIncident(
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateClassIncidentDto,
  ) {
    return this.incidents.create(dojoId, req.user.sub, dto);
  }

  @Patch('class-incidents/:id')
  reviewIncident(
    @Param('dojoId') dojoId: string,
    @Param('id') id: string,
    @Req() req: AuthenticatedRequest,
    @Body() dto: ReviewClassIncidentDto,
  ) {
    return this.incidents.review(dojoId, id, req.user.sub, dto);
  }
}
