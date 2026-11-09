import type { AuthenticatedRequest } from '../auth/authenticated-request';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { DojoRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DojoRoles } from '../authorization/decorators/dojo-roles.decorator';
import { DojoRoleGuard } from '../authorization/guards/dojo-role.guard';
import { BillingService } from './billing.service';
import { StartCheckoutDto } from './dto/start-checkout.dto';
import { PlanSubscriptionService } from './plan-subscription.service';

@Controller('dojos/:dojoId/billing')
@UseGuards(JwtAuthGuard, DojoRoleGuard)
export class DojoBillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly subscriptions: PlanSubscriptionService,
  ) {}

  @Get()
  @DojoRoles(DojoRole.PROFESSOR, DojoRole.INSTRUCTOR)
  usage(@Param('dojoId') dojoId: string) {
    return this.billing.getUsage(dojoId);
  }

  @Post('checkout')
  @DojoRoles(DojoRole.PROFESSOR)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  checkout(
    @Param('dojoId') dojoId: string,
    @Body() dto: StartCheckoutDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.subscriptions.startCheckout(
      dojoId,
      req.user.sub,
      dto.planSlug,
      dto.payerEmail,
      dto.expectedPriceCents,
    );
  }

  @Post('sync')
  @HttpCode(200)
  @DojoRoles(DojoRole.PROFESSOR)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  sync(@Param('dojoId') dojoId: string) {
    return this.subscriptions.sync(dojoId);
  }

  @Post('cancel')
  @HttpCode(200)
  @DojoRoles(DojoRole.PROFESSOR)
  cancel(@Param('dojoId') dojoId: string) {
    return this.subscriptions.cancel(dojoId);
  }

  @Get('charges')
  @DojoRoles(DojoRole.PROFESSOR)
  charges(@Param('dojoId') dojoId: string) {
    return this.subscriptions.listCharges(dojoId);
  }
}
