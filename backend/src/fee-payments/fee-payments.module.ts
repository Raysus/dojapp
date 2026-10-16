import { TuuPaymentsService } from './tuu-payments.service'
import { TuuClient } from './tuu.client'
import { Module } from '@nestjs/common'
import { AuthorizationModule } from '../authorization/authorization.module'
import { MercadoPagoClient } from '../billing/mercadopago.client'
import { PrismaModule } from '../prisma/prisma.module'
import { DojoPaymentsController, FeePaymentsController } from './fee-payments.controller'
import { FeePaymentsService } from './fee-payments.service'

@Module({
  imports: [PrismaModule, AuthorizationModule],
  controllers: [DojoPaymentsController, FeePaymentsController],
  providers: [FeePaymentsService, MercadoPagoClient, TuuPaymentsService, TuuClient],
  exports: [FeePaymentsService],
})
export class FeePaymentsModule {}
