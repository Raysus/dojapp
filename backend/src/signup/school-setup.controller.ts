import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { SchoolSetupService } from './school-setup.service';
import {
  SetupClassDto,
  SetupDetailsDto,
  SetupFeesDto,
  SetupStepDto,
  SetupStudentsDto,
  SetupVersionDto,
} from './school-setup.dto';

@Controller('dojos/:dojoId/setup/wizard')
@UseGuards(DojoRoleGuard)
export class SchoolSetupController {
  constructor(private readonly setup: SchoolSetupService) {}
  @Get()
  @DojoRoles(DojoRole.PROFESSOR)
  status(@Req() req: AuthenticatedRequest, @Param('dojoId') dojoId: string) {
    return this.setup.status(req.user.sub, dojoId);
  }
  @Put('details')
  @DojoRoles(DojoRole.PROFESSOR)
  details(
    @Req() req: AuthenticatedRequest,
    @Param('dojoId') dojoId: string,
    @Body() dto: SetupDetailsDto,
  ) {
    return this.setup.details(req.user.sub, dojoId, dto);
  }
  @Put('class')
  @DojoRoles(DojoRole.PROFESSOR)
  addClass(
    @Req() req: AuthenticatedRequest,
    @Param('dojoId') dojoId: string,
    @Body() dto: SetupClassDto,
  ) {
    return this.setup.addClass(req.user.sub, dojoId, dto);
  }
  @Put('fees')
  @DojoRoles(DojoRole.PROFESSOR)
  fees(
    @Req() req: AuthenticatedRequest,
    @Param('dojoId') dojoId: string,
    @Body() dto: SetupFeesDto,
  ) {
    return this.setup.fees(req.user.sub, dojoId, dto);
  }
  @Put('students')
  @DojoRoles(DojoRole.PROFESSOR)
  students(
    @Req() req: AuthenticatedRequest,
    @Param('dojoId') dojoId: string,
    @Body() dto: SetupStudentsDto,
  ) {
    return this.setup.students(req.user.sub, dojoId, dto);
  }
  @Put('step')
  @DojoRoles(DojoRole.PROFESSOR)
  step(
    @Req() req: AuthenticatedRequest,
    @Param('dojoId') dojoId: string,
    @Body() dto: SetupStepDto,
  ) {
    return this.setup.step(req.user.sub, dojoId, dto.version, dto.step);
  }
  @Put('complete')
  @DojoRoles(DojoRole.PROFESSOR)
  complete(
    @Req() req: AuthenticatedRequest,
    @Param('dojoId') dojoId: string,
    @Body() dto: SetupVersionDto,
  ) {
    return this.setup.complete(req.user.sub, dojoId, dto.version);
  }
}
