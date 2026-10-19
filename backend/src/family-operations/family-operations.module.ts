import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { FamilyPaymentsService } from './family-payments.service';
import { FamilyReportsService } from './family-reports.service';
import {
  FamilyPaymentsController,
  FamilyReadController,
  FamilyReportsController,
} from './family-operations.controller';
@Module({
  imports: [PrismaModule, AuthorizationModule],
  controllers: [
    FamilyPaymentsController,
    FamilyReadController,
    FamilyReportsController,
  ],
  providers: [FamilyPaymentsService, FamilyReportsService],
})
export class FamilyOperationsModule {}
