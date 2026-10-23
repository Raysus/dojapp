import type { AuthenticatedRequest } from '../auth/authenticated-request';
import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import { DojoRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { AuditService } from './audit.service';

@Controller('dojos/:dojoId/activity')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  list(@Param('dojoId') dojoId: string, @Req() req: AuthenticatedRequest) {
    return this.audit.list(dojoId, req.user.sub);
  }
}
