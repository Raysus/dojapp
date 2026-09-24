import { Module } from '@nestjs/common'
import { AuthorizationModule } from '../authorization/authorization.module'
import { PrismaModule } from '../prisma/prisma.module'
import { AdminBillingController } from './admin-billing.controller'
import { BillingController } from './billing.controller'
import { BillingService } from './billing.service'
import { DojoBillingController } from './dojo-billing.controller'

@Module({
  imports: [PrismaModule, AuthorizationModule],
  controllers: [BillingController, DojoBillingController, AdminBillingController],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}
