import { Module } from '@nestjs/common'
import { MetricsService } from './metrics.service'
import { MetricsController } from './metrics.controller'
import { PrismaModule } from '../prisma/prisma.module'
import { AuthorizationModule } from '../authorization/authorization.module'
import { BillingModule } from '../billing/billing.module'

@Module({
  imports: [PrismaModule, AuthorizationModule, BillingModule],
  controllers: [MetricsController],
  providers: [MetricsService],
})
export class MetricsModule {}
