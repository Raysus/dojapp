import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import { BillingModule } from '../billing/billing.module';
import { PrismaModule } from '../prisma/prisma.module';
import { BudoController, MyBudoController } from './budo.controller';
import { BudoService } from './budo.service';

@Module({
  imports: [PrismaModule, AuthorizationModule, BillingModule],
  controllers: [BudoController, MyBudoController],
  exports: [BudoService],
  providers: [BudoService],
})
export class BudoModule {}
