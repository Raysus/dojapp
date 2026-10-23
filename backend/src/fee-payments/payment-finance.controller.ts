import { Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { DojoRole, UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { Roles } from '../authorization/decorators/roles.decorator';
import { RolesGuard } from '../authorization/guards/roles.guard';
import { PaymentFinanceService } from './payment-finance.service';

@Controller('dojos/:dojoId/payments/finance')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class DojoPaymentFinanceController {
  constructor(private readonly finance: PaymentFinanceService) {}
  @Get()
  @DojoRoles(DojoRole.PROFESSOR)
  report(@Param('dojoId') dojoId: string, @Query('month') month?: string) {
    return this.finance.report(month, dojoId);
  }
  @Post(':id/refresh')
  @DojoRoles(DojoRole.PROFESSOR)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  refresh(@Param('dojoId') dojoId: string, @Param('id') id: string) {
    return this.finance.refresh(id, dojoId);
  }
}

@Controller('admin/payment-commissions')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminPaymentFinanceController {
  constructor(private readonly finance: PaymentFinanceService) {}
  @Get()
  report(@Query('month') month?: string) {
    return this.finance.report(month);
  }
  @Post(':id/refresh')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  refresh(@Param('id') id: string) {
    return this.finance.refresh(id);
  }
}
