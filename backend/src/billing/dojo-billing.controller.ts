import { Controller, Get, Param, UseGuards } from '@nestjs/common'
import { DojoRole } from '@prisma/client'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator'
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard'
import { BillingService } from './billing.service'

@Controller('dojos/:dojoId/billing')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class DojoBillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  usage(@Param('dojoId') dojoId: string) {
    return this.billing.getUsage(dojoId)
  }
}
