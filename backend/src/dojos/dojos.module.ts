import { Module } from '@nestjs/common';
import { DojosService } from './dojos.service';
import { DojosController } from './dojos.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { BillingModule } from '../billing/billing.module';

@Module({
  imports: [PrismaModule, AuthorizationModule, BillingModule],
  providers: [DojosService],
  controllers: [DojosController],
})
export class DojosModule {}
