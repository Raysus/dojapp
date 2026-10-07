import { Module } from '@nestjs/common'
import { AuthorizationModule } from '../authorization/authorization.module'
import { PrismaModule } from '../prisma/prisma.module'
import { AdminBillingController } from './admin-billing.controller'
import { BillingController } from './billing.controller'
import { BillingService } from './billing.service'
import { DojoBillingController } from './dojo-billing.controller'
import { MercadoPagoClient } from './mercadopago.client'
import { PlanSubscriptionService } from './plan-subscription.service'

@Module({
  imports: [PrismaModule, AuthorizationModule],
  controllers: [BillingController, DojoBillingController, AdminBillingController],
  providers: [BillingService, MercadoPagoClient, PlanSubscriptionService],
  exports: [BillingService],
})
export class BillingModule {}
