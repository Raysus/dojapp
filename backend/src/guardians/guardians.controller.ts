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
import { DojoRole, UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { Roles } from '../authorization/decorators/roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { AddGuardianDto, GuardianConsentsDto } from './dto/guardians.dto';
import { GuardiansService } from './guardians.service';

@Controller('dojos/:dojoId/students/:studentId/guardians')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class GuardiansController {
  constructor(private readonly guardians: GuardiansService) {}

  @Get()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  list(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.guardians.listForStudent(dojoId, studentId, req.user.sub);
  }

  @Post()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  add(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Body() dto: AddGuardianDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.guardians.add(dojoId, studentId, req.user.sub, dto);
  }

  @Delete(':linkId')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  remove(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Param('linkId') linkId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.guardians.remove(dojoId, studentId, linkId, req.user.sub);
  }

  @Post(':linkId/password-link')
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  sendLink(
    @Param('dojoId') dojoId: string,
    @Param('studentId') studentId: string,
    @Param('linkId') linkId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.guardians.sendLink(dojoId, studentId, linkId, req.user.sub);
  }
}

@Controller('guardians/me/children')
@UseGuards(JwtAuthGuard)
export class MyChildrenController {
  constructor(private readonly guardians: GuardiansService) {}
  @Get('agenda')
  @Roles(UserRole.GUARDIAN, UserRole.STUDENT, UserRole.PROFESSOR)
  agenda(@Req() req: AuthenticatedRequest) {
    return this.guardians.agenda(req.user.sub);
  }

  @Get()
  @Roles(UserRole.GUARDIAN, UserRole.STUDENT, UserRole.PROFESSOR)
  list(@Req() req: AuthenticatedRequest) {
    return this.guardians.children(req.user.sub);
  }

  @Get(':studentId/dojos/:dojoId/contents/:contentId')
  content(
    @Param('studentId') studentId: string,
    @Param('dojoId') dojoId: string,
    @Param('contentId') contentId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.guardians.readContent(
      req.user.sub,
      studentId,
      dojoId,
      contentId,
    );
  }
  @Get(':studentId/dojos/:dojoId/tournament-calls')
  calls(
    @Param('studentId') studentId: string,
    @Param('dojoId') dojoId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.guardians.calls(req.user.sub, studentId, dojoId);
  }

  @Post(':studentId/consents')
  @Roles(UserRole.GUARDIAN, UserRole.STUDENT, UserRole.PROFESSOR)
  consents(
    @Param('studentId') studentId: string,
    @Body() dto: GuardianConsentsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.guardians.signConsents(req.user.sub, studentId, dto);
  }
}
