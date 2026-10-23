import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../authorization/decorators/roles.decorator';
import { RolesGuard } from '../authorization/guards/roles.guard';
import { BillingService } from './billing.service';
import { AssignPlanDto } from './dto/assign-plan.dto';

@Controller('admin/billing')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminBillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('plans')
  listPlans() {
    return this.billing.listPublicPlans();
  }

  @Get('dojos')
  listDojos() {
    return this.billing.listDojoSubscriptions();
  }

  @Get('inquiries')
  listInquiries() {
    return this.billing.listInquiries();
  }

  @Patch('dojos/:dojoId')
  assignPlan(@Param('dojoId') dojoId: string, @Body() dto: AssignPlanDto) {
    return this.billing.assignPlan(dojoId, dto.planId, dto.notes);
  }
}
