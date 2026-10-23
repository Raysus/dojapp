import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Throttle } from '@nestjs/throttler';
import { DojoRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Public } from '../auth/decorators/public.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { EnrollmentTokenDto } from '../enrollment/enrollment.dto';
import { ExtensionsService } from './extensions.service';
import { EnrollmentExtrasService } from './enrollment-extras.service';
import { InventoryAlertsService } from './inventory-alerts.service';
import {
  PublicTrialDto,
  PublicTrialDateDto,
  RequirementDto,
  TrialOffersDto,
  TemplateDto,
  StockAlertsDto,
} from './management.dto';
@Controller('dojos/:dojoId/management')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class ExtensionsController {
  constructor(
    private readonly service: ExtensionsService,
    private readonly alerts: InventoryAlertsService,
  ) {}
  @Get('requirements')
  @DojoRoles(DojoRole.PROFESSOR)
  @Header('Cache-Control', 'no-store')
  requirements(@Param('dojoId') d: string, @Req() r: AuthenticatedRequest) {
    return this.service.requirements(d, r.user.sub);
  }
  @Post('requirements') @DojoRoles(DojoRole.PROFESSOR) requirement(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: RequirementDto,
  ) {
    return this.service.addRequirement(d, r.user.sub, b);
  }
  @Post('requirements/:id/archive') @DojoRoles(DojoRole.PROFESSOR) archive(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.service.archiveRequirement(d, r.user.sub, id);
  }
  @Get('trial-offers')
  @DojoRoles(DojoRole.PROFESSOR)
  @Header('Cache-Control', 'no-store')
  offers(@Param('dojoId') d: string, @Req() r: AuthenticatedRequest) {
    return this.service.offers(d, r.user.sub);
  }
  @Put('trial-offers') @DojoRoles(DojoRole.PROFESSOR) saveOffers(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: TrialOffersDto,
  ) {
    return this.service.saveOffers(d, r.user.sub, b);
  }
  @Get('cycle-templates')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  @Header('Cache-Control', 'no-store')
  templates(@Param('dojoId') d: string, @Req() r: AuthenticatedRequest) {
    return this.service.templates(d, r.user.sub);
  }
  @Post('cycles/:id/template')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  template(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() b: TemplateDto,
  ) {
    return this.service.saveTemplate(d, r.user.sub, id, b);
  }
  @Post('cycle-templates/:id/archive')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  archiveTemplate(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.service.archiveTemplate(d, r.user.sub, id);
  }
  @Get('inventory-alerts')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  @Header('Cache-Control', 'no-store')
  inventoryAlerts(@Param('dojoId') d: string, @Req() r: AuthenticatedRequest) {
    return this.alerts.list(d, r.user.sub);
  }
  @Put('inventory-alerts/preference')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  preference(
    @Param('dojoId') d: string,
    @Req() r: AuthenticatedRequest,
    @Body() b: StockAlertsDto,
  ) {
    return this.alerts.preference(d, r.user.sub, b.enabled);
  }
}
@Controller('public/enrollments')
export class PublicTrialController {
  constructor(
    private readonly extras: EnrollmentExtrasService,
    private readonly prisma: PrismaService,
  ) {}
  @Public()
  @Post('documents/requirements')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  async requirements(@Body() b: EnrollmentTokenDto) {
    const r = await this.extras.token(b.token);
    return this.prisma.enrollmentRequirement.findMany({
      where: { dojoId: r.dojoId, archivedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true, title: true, required: true, expiryRequired: true },
    });
  }
  @Public()
  @Post('trial-availability')
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  availability(@Body() b: PublicTrialDateDto) {
    return this.extras.publicAvailability(b.token, b.date);
  }
  @Public()
  @Post('trial')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  reserve(@Body() b: PublicTrialDto) {
    return this.extras.publicReserve(b.token, b);
  }
  @Public()
  @Post('trial/cancel')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  cancel(@Body() b: EnrollmentTokenDto) {
    return this.extras.publicCancel(b.token);
  }
}
