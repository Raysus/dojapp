import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DojoRole, UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { Roles } from '../authorization/decorators/roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import {
  FeeAgreementDto,
  FeePlanDto,
  FeeSettingsDto,
  GenerateDuesDto,
  StudentFeeDto,
} from './dto/fees.dto';
import { FeesService } from './fees.service';

@Controller('dojos/:dojoId/fees')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class DojoFeesController {
  constructor(private readonly fees: FeesService) {}

  @Get()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  overview(@Param('dojoId') dojoId: string) {
    return this.fees.overview(dojoId);
  }

  @Get('status')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  status(@Param('dojoId') dojoId: string) {
    return this.fees.isConfigured(dojoId);
  }

  @Patch('settings')
  @DojoRoles(DojoRole.PROFESSOR)
  settings(@Param('dojoId') dojoId: string, @Body() dto: FeeSettingsDto) {
    return this.fees.updateSettings(dojoId, dto);
  }

  @Post('plans')
  @DojoRoles(DojoRole.PROFESSOR)
  createPlan(@Param('dojoId') dojoId: string, @Body() dto: FeePlanDto) {
    return this.fees.createPlan(dojoId, dto);
  }

  @Patch('plans/:planId')
  @DojoRoles(DojoRole.PROFESSOR)
  updatePlan(
    @Param('dojoId') dojoId: string,
    @Param('planId') planId: string,
    @Body() dto: FeePlanDto,
  ) {
    return this.fees.updatePlan(dojoId, planId, dto);
  }

  @Delete('plans/:planId')
  @DojoRoles(DojoRole.PROFESSOR)
  removePlan(@Param('dojoId') dojoId: string, @Param('planId') planId: string) {
    return this.fees.removePlan(dojoId, planId);
  }

  @Post('agreements')
  @DojoRoles(DojoRole.PROFESSOR)
  createAgreement(
    @Param('dojoId') dojoId: string,
    @Body() dto: FeeAgreementDto,
  ) {
    return this.fees.createAgreement(dojoId, dto);
  }

  @Patch('agreements/:agreementId')
  @DojoRoles(DojoRole.PROFESSOR)
  updateAgreement(
    @Param('dojoId') dojoId: string,
    @Param('agreementId') agreementId: string,
    @Body() dto: FeeAgreementDto,
  ) {
    return this.fees.updateAgreement(dojoId, agreementId, dto);
  }

  @Delete('agreements/:agreementId')
  @DojoRoles(DojoRole.PROFESSOR)
  removeAgreement(
    @Param('dojoId') dojoId: string,
    @Param('agreementId') agreementId: string,
  ) {
    return this.fees.removeAgreement(dojoId, agreementId);
  }

  @Put('students/:studentId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  assign(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Body() dto: StudentFeeDto,
  ) {
    return this.fees.assignStudent(dojoId, studentId, dto);
  }

  @Post('dues')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  generateDues(
    @Param('dojoId') dojoId: string,
    @Body() dto: GenerateDuesDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.fees.generateDues(dojoId, dto.period, req.user.sub);
  }
}

@Controller('students/me/fees')
@UseGuards(JwtAuthGuard)
export class StudentFeesController {
  constructor(private readonly fees: FeesService) {}

  @Get()
  @Roles(UserRole.STUDENT)
  listMine(@Req() req: AuthenticatedRequest) {
    return this.fees.listMine(req.user.sub);
  }
}
