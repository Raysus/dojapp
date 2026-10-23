import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { MonthlyOverviewService } from './monthly-overview.service';
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { FamilyPaymentsService } from './family-payments.service';
import { FamilyReportsService } from './family-reports.service';
import {
  FamilyAgreementDto,
  FamilyPaymentDto,
  FamilyReportDto,
} from './family-operations.dto';
@Controller('dojos/:dojoId/families')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
@DojoRoles(DojoRole.PROFESSOR)
export class FamilyPaymentsController {
  constructor(private readonly payments: FamilyPaymentsService) {}
  @Get() list(@Param('dojoId') d: string, @Req() r: AuthenticatedRequest) {
    return this.payments.families(d, r.user.sub);
  }
  @Get(':guardianId/payments') read(
    @Param('dojoId') d: string,
    @Param('guardianId') g: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.payments.summary(d, g, r.user.sub, true);
  }
  @Post(':guardianId/payments') register(
    @Param('dojoId') d: string,
    @Param('guardianId') g: string,
    @Req() r: AuthenticatedRequest,
    @Body() dto: FamilyPaymentDto,
  ) {
    return this.payments.register(d, g, r.user.sub, dto);
  }
  @Post(':guardianId/agreement') agreement(
    @Param('dojoId') d: string,
    @Param('guardianId') g: string,
    @Req() r: AuthenticatedRequest,
    @Body() dto: FamilyAgreementDto,
  ) {
    return this.payments.agreement(d, g, r.user.sub, dto);
  }
}
@Controller('family-operations')
@UseGuards(JwtAuthGuard)
export class FamilyReadController {
  constructor(
    private readonly payments: FamilyPaymentsService,
    private readonly reports: FamilyReportsService,
  ) {}
  @Get('payments/:dojoId') paymentsRead(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.payments.summary(d, r.user.sub, r.user.sub);
  }
  @Get('reports/:dojoId/:studentId') reportsRead(
    @Param('dojoId') d: string,
    @Param('studentId') s: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.reports.published(d, s, r.user.sub);
  }
}
@Controller('dojos/:dojoId/students/:studentId/family-report')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class FamilyReportsController {
  constructor(private readonly reports: FamilyReportsService) {}
  @Get()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  read(
    @Param('dojoId') d: string,
    @Param('studentId') s: string,
    @Query('period') p: string,
    @Req() r: AuthenticatedRequest,
  ) {
    return this.reports.read(d, s, r.user.sub, p);
  }
  @Post()
  @DojoRoles(DojoRole.PROFESSOR)
  save(
    @Param('dojoId') d: string,
    @Param('studentId') s: string,
    @Req() r: AuthenticatedRequest,
    @Body() dto: FamilyReportDto,
  ) {
    return this.reports.save(d, s, r.user.sub, dto);
  }
}

@Controller('dojos/:dojoId/monthly-overview')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class MonthlyOverviewController {
  constructor(private readonly overview: MonthlyOverviewService) {}
  @Get()
  @DojoRoles(DojoRole.PROFESSOR)
  read(
    @Param('dojoId') dojoId: string,
    @Query('month') month: string | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.overview.read(dojoId, req.user.sub, month);
  }
}
