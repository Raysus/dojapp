import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { BillingModule } from '../billing/billing.module';
import { PrismaModule } from '../prisma/prisma.module';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';

@Module({
  imports: [PrismaModule, AuthorizationModule, BillingModule],
  controllers: [FinanceController],
  providers: [FinanceService],
})
export class FinanceModule {}
