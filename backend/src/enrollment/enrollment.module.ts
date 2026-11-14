import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { BillingModule } from '../billing/billing.module';
import { PrismaModule } from '../prisma/prisma.module';
import {
  EnrollmentController,
  PublicEnrollmentController,
  StudentAccessController,
} from './enrollment.controller';
import { EnrollmentService } from './enrollment.service';
@Module({
  imports: [PrismaModule, AuthModule, AuthorizationModule, BillingModule],
  controllers: [
    EnrollmentController,
    PublicEnrollmentController,
    StudentAccessController,
  ],
  providers: [EnrollmentService],
  exports: [EnrollmentService],
})
export class EnrollmentModule {}
